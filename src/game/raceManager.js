const snailMovement = require('./snailMovement');
const { FixedMultiplierPayout } = require('./payoutCalculator');

class RaceManager {
    constructor(db, daemonRPC, walletRPC, config) {
        this.db = db;
        this.daemon = daemonRPC;
        this.wallet = walletRPC;
        this.config = config;
        this.lastProcessedBlock = 0;
        this.pollInterval = config.daemon.pollInterval;
        this.intervalHandle = null;
        this.payoutCalc = new FixedMultiplierPayout(
            config.game.betAmount,
            config.game.payoutMultiplier
        );
    }

    async start() {
        // Resume from last processed block in DB, or skip to current height on fresh start
        await this.initializeLastBlock();
        console.log('Race manager started at block', this.lastProcessedBlock, '- polling every', this.pollInterval, 'ms');
        this.tick();
        this.intervalHandle = setInterval(() => this.tick(), this.pollInterval);
    }

    async initializeLastBlock() {
        // Check if we have any race blocks in the database
        const result = await this.db.query(
            'SELECT MAX(block_height) as max_block FROM race_blocks'
        );
        const dbMax = result.rows[0]?.max_block;

        if (dbMax) {
            // Resume from where we left off
            this.lastProcessedBlock = dbMax;
            console.log(`Resuming from last DB block: ${dbMax}`);
        } else {
            // Fresh start - skip to current block height, don't replay history
            const currentBlock = await this.daemon.getBlockHeight();
            if (currentBlock) {
                // Start from the beginning of the current cycle so we catch the current race
                const { cycleLength } = this.config.game;
                const currentRaceStart = Math.floor(currentBlock / cycleLength) * cycleLength;
                this.lastProcessedBlock = currentRaceStart - 1;
                console.log(`Fresh start - skipping to current race at block ${currentRaceStart} (chain height: ${currentBlock})`);
            }
        }
    }

    stop() {
        if (this.intervalHandle) {
            clearInterval(this.intervalHandle);
            this.intervalHandle = null;
        }
    }

    async tick() {
        try {
            const currentBlock = await this.daemon.getBlockHeight();
            if (!currentBlock || currentBlock <= this.lastProcessedBlock) return;

            for (let block = this.lastProcessedBlock + 1; block <= currentBlock; block++) {
                await this.processBlock(block);
            }

            this.lastProcessedBlock = currentBlock;
        } catch (err) {
            // Don't spam logs for blocks that haven't been mined yet
            if (!err.message.includes('greater than')) {
                console.error('RaceManager tick error:', err.message);
            }
        }
    }

    async processBlock(blockHeight) {
        const { cycleLength, bettingBlocks } = this.config.game;
        const cyclePosition = blockHeight % cycleLength;
        const raceNumber = Math.floor(blockHeight / cycleLength);

        if (cyclePosition < bettingBlocks) {
            await this.handleBettingPhase(raceNumber, blockHeight, cyclePosition);
        } else {
            await this.handleRacingPhase(raceNumber, blockHeight, cyclePosition);
        }
    }

    async handleBettingPhase(raceNumber, blockHeight, cyclePosition) {
        await this.ensureRaceExists(raceNumber, blockHeight);

        // Expire old payments on first block of betting period
        if (cyclePosition === 0) {
            await this.expireOldPayments(raceNumber);
        }
    }

    async handleRacingPhase(raceNumber, blockHeight, cyclePosition) {
        let race = await this.getRace(raceNumber);
        if (!race) return;

        if (race.status === 'betting') {
            await this.transitionToRacing(race);
            // Re-fetch so we have the updated status
            race = await this.getRace(raceNumber);
        }

        if (!race || race.status !== 'racing') return;

        const { bettingBlocks, racingBlocks } = this.config.game;
        const blockSequence = cyclePosition - bettingBlocks;

        // Skip if already processed
        const existing = await this.db.query(
            'SELECT 1 FROM race_blocks WHERE race_id = $1 AND block_height = $2',
            [race.id, blockHeight]
        );
        if (existing.rows.length > 0) return;

        // Get block hash
        const blockHash = await this.daemon.getBlockHash(blockHeight);
        const lastChar = blockHash.slice(-1).toLowerCase();

        // Get current positions
        const prevBlock = await this.db.query(
            'SELECT snail_positions FROM race_blocks WHERE race_id = $1 ORDER BY block_sequence DESC LIMIT 1',
            [race.id]
        );
        const currentPositions = prevBlock.rows.length > 0
            ? prevBlock.rows[0].snail_positions
            : snailMovement.initialPositions();

        // Calculate new positions
        const newPositions = snailMovement.calculateMovements(
            lastChar, currentPositions, this.config.game.maxRing
        );

        // Store block result
        await this.db.query(
            `INSERT INTO race_blocks (race_id, block_height, block_hash, hash_last_char, snail_positions, block_sequence)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [race.id, blockHeight, blockHash, lastChar, JSON.stringify(newPositions), blockSequence]
        );

        console.log(`Race #${race.race_number} block ${blockSequence}: hash ...${lastChar}, positions updated`);

        // Check for winners (snails that reached ring 16)
        const winners = snailMovement.checkWinner(newPositions, this.config.game.maxRing);
        if (winners) {
            await this.finishRace(race.id, winners, blockHeight);
            return;
        }

        // Last block of race? Furthest snail(s) win
        if (blockSequence === racingBlocks - 1) {
            const allBlocks = await this.db.query(
                'SELECT snail_positions, block_sequence FROM race_blocks WHERE race_id = $1 ORDER BY block_sequence',
                [race.id]
            );
            const furthest = snailMovement.determineFurthestSnail(allBlocks.rows);
            await this.finishRace(race.id, furthest, blockHeight);
        }
    }

    async ensureRaceExists(raceNumber, blockHeight) {
        const { cycleLength, bettingBlocks } = this.config.game;
        const startBlock = raceNumber * cycleLength;
        const raceStartBlock = startBlock + bettingBlocks;

        await this.db.query(
            `INSERT INTO races (race_number, start_block, race_start_block, status)
             VALUES ($1, $2, $3, 'betting')
             ON CONFLICT (race_number) DO NOTHING`,
            [raceNumber, startBlock, raceStartBlock]
        );
    }

    async getRace(raceNumber) {
        const result = await this.db.query(
            'SELECT * FROM races WHERE race_number = $1', [raceNumber]
        );
        return result.rows[0] || null;
    }

    async transitionToRacing(race) {
        // Clean up unpaid reservations (bets created at bet time but never paid for)
        const deleted = await this.db.query(
            'DELETE FROM bets WHERE race_id = $1 AND payment_id IS NULL AND is_house = false RETURNING snail',
            [race.id]
        );
        if (deleted.rows.length > 0) {
            console.log(`Race #${race.race_number}: cleaned up ${deleted.rows.length} unpaid reservation(s): ${deleted.rows.map(r => r.snail).join(',')}`);
        }

        // Fill unbetted snails with house bets
        const existingBets = await this.db.query(
            'SELECT snail FROM bets WHERE race_id = $1', [race.id]
        );
        const bettedSnails = new Set(existingBets.rows.map(r => r.snail));

        for (const snailChar of snailMovement.HEX_CHARS) {
            if (!bettedSnails.has(snailChar)) {
                await this.db.query(
                    `INSERT INTO bets (race_id, snail, amount, is_house)
                     VALUES ($1, $2, $3, TRUE)
                     ON CONFLICT (race_id, snail) DO NOTHING`,
                    [race.id, snailChar, Number(this.config.game.betAmount)]
                );
            }
        }

        await this.db.query(
            "UPDATE races SET status = 'racing' WHERE id = $1", [race.id]
        );

        console.log(`Race #${race.race_number} transitioned to racing`);
    }

    async finishRace(raceId, winnerSnails, winningBlock) {
        // winnerSnails is always an array now
        const winners = Array.isArray(winnerSnails) ? winnerSnails : [winnerSnails];
        const winnerStr = winners.join(',');

        await this.db.query(
            "UPDATE races SET status = 'finished', winner_snail = $2, winning_block = $3, finished_at = NOW() WHERE id = $1",
            [raceId, winnerStr, winningBlock]
        );

        console.log(`Race finished! Winner${winners.length > 1 ? 's' : ''}: ${winners.map(w => w.toUpperCase()).join(', ')}`);

        await this.processPayouts(raceId, winners);
    }

    async processPayouts(raceId, winnerSnails) {
        const betsResult = await this.db.query(
            'SELECT b.*, u.payout_address FROM bets b LEFT JOIN users u ON b.user_id = u.id WHERE b.race_id = $1 AND (b.is_house = true OR b.payment_id IS NOT NULL)',
            [raceId]
        );

        const payouts = this.payoutCalc.calculate(winnerSnails, betsResult.rows);

        for (const payout of payouts) {
            if (!payout.bet.payout_address) {
                console.log(`Winner has no payout address set, skipping payout`);
                continue;
            }

            await this.db.query(
                `INSERT INTO payouts (user_id, race_id, bet_id, amount, payout_address, status)
                 VALUES ($1, $2, $3, $4, $5, 'pending')`,
                [payout.bet.user_id, raceId, payout.bet.id, payout.amount, payout.bet.payout_address]
            );

            await this.db.query(
                'UPDATE users SET total_won = total_won + $2 WHERE id = $1',
                [payout.bet.user_id, payout.amount]
            );
        }
    }

    async processPendingPayouts() {
        const pending = await this.db.query(
            "SELECT * FROM payouts WHERE status = 'pending' ORDER BY created_at ASC LIMIT 10"
        );

        for (const payout of pending.rows) {
            try {
                await this.db.query(
                    "UPDATE payouts SET status = 'processing' WHERE id = $1", [payout.id]
                );

                const result = await this.wallet.sendPayout(payout.payout_address, payout.amount);

                await this.db.query(
                    "UPDATE payouts SET status = 'completed', tx_hash = $2, processed_at = NOW() WHERE id = $1",
                    [payout.id, result.txHash]
                );

                console.log(`Payout ${payout.id} sent: ${result.txHash}`);
            } catch (err) {
                await this.db.query(
                    "UPDATE payouts SET status = 'failed' WHERE id = $1", [payout.id]
                );
                console.error(`Payout ${payout.id} failed:`, err.message);
            }
        }
    }

    async expireOldPayments(currentRaceNumber) {
        await this.db.query(
            `UPDATE payments SET status = 'expired'
             WHERE status = 'pending'
             AND race_id IN (SELECT id FROM races WHERE race_number < $1)`,
            [currentRaceNumber]
        );
    }

    /**
     * Get current race state for rendering.
     */
    async getCurrentState() {
        const currentBlock = this.daemon.lastBlockHeight;
        const { cycleLength, bettingBlocks, racingBlocks } = this.config.game;
        const raceNumber = Math.floor(currentBlock / cycleLength);
        const cyclePos = currentBlock % cycleLength;
        const phase = cyclePos < bettingBlocks ? 'betting' : 'racing';
        const blocksRemaining = phase === 'betting'
            ? bettingBlocks - cyclePos
            : cycleLength - cyclePos;

        return { currentBlock, raceNumber, cyclePos, phase, blocksRemaining };
    }
}

module.exports = RaceManager;
