require('dotenv').config();

const express = require('express');
const path = require('path');
const config = require('./config');
const DatabaseManager = require('./db/databaseManager');
const DaemonRPC = require('./rpc/daemonRPC');
const WalletRPC = require('./payments/walletRPC');
const RaceManager = require('./game/raceManager');
const PaymentMonitor = require('./payments/paymentMonitor');
const { generatePaymentQR, formatAtomic } = require('./payments/qrService');
const createSessionMiddleware = require('./middleware/session');
const snailMovement = require('./game/snailMovement');
const crypto = require('crypto');

const SNAIL_COLORS = [
    '#FF4444', '#FF8800', '#FFCC00', '#88FF00',
    '#00FF44', '#00FFCC', '#0088FF', '#0044FF',
    '#8800FF', '#CC00FF', '#FF00CC', '#FF0088',
    '#CC4444', '#448844', '#448888', '#888844'
];

// Full color palettes for the animated snail SVGs (CSS custom properties)
const SNAIL_PALETTES = [
    // 0 - Red
    { shell1: '#CC2222', shell2: '#FF6644', shell3: '#FF4444', 'shell-band1': '#991111', 'shell-band2': '#FF4422', 'shell-band3': '#FF6666', body1: '#CC4444', body2: '#DD6666', 'body-dark': '#881111', tentacle: '#DDAAAA', ooze: '#FF6644', ooze2: '#FF8855', texture: '#881111' },
    // 1 - Orange
    { shell1: '#DD6600', shell2: '#FFAA33', shell3: '#FF8800', 'shell-band1': '#BB4400', 'shell-band2': '#FF9922', 'shell-band3': '#FFAA55', body1: '#DD7722', body2: '#EE9944', 'body-dark': '#994400', tentacle: '#FFCC99', ooze: '#FFAA33', ooze2: '#FFBB55', texture: '#994400' },
    // 2 - Yellow
    { shell1: '#CCAA00', shell2: '#FFEE44', shell3: '#FFCC00', 'shell-band1': '#AA8800', 'shell-band2': '#FFDD22', 'shell-band3': '#FFDD66', body1: '#CCAA22', body2: '#DDBB44', 'body-dark': '#887700', tentacle: '#FFEEBB', ooze: '#FFEE44', ooze2: '#FFEE66', texture: '#887700' },
    // 3 - Lime
    { shell1: '#66AA00', shell2: '#AAFF44', shell3: '#88FF00', 'shell-band1': '#448800', 'shell-band2': '#99EE22', 'shell-band3': '#AAFF55', body1: '#77AA22', body2: '#99CC44', 'body-dark': '#447700', tentacle: '#CCFFAA', ooze: '#AAFF44', ooze2: '#BBFF66', texture: '#447700' },
    // 4 - Green
    { shell1: '#00AA33', shell2: '#44FF77', shell3: '#00FF44', 'shell-band1': '#008822', 'shell-band2': '#33EE55', 'shell-band3': '#55FF77', body1: '#22AA44', body2: '#44CC66', 'body-dark': '#006622', tentacle: '#AAFFCC', ooze: '#44FF77', ooze2: '#66FF88', texture: '#006622' },
    // 5 - Teal
    { shell1: '#00AAAA', shell2: '#44FFEE', shell3: '#00FFCC', 'shell-band1': '#008888', 'shell-band2': '#33EEDD', 'shell-band3': '#55FFEE', body1: '#22AAAA', body2: '#44CCCC', 'body-dark': '#006666', tentacle: '#AAFFEE', ooze: '#44FFEE', ooze2: '#66FFEE', texture: '#006666' },
    // 6 - Sky Blue
    { shell1: '#0066CC', shell2: '#44AAFF', shell3: '#0088FF', 'shell-band1': '#0044AA', 'shell-band2': '#3399EE', 'shell-band3': '#55AAFF', body1: '#2266CC', body2: '#4488DD', 'body-dark': '#003388', tentacle: '#AACCFF', ooze: '#44AAFF', ooze2: '#66BBFF', texture: '#003388' },
    // 7 - Blue
    { shell1: '#0033CC', shell2: '#4466FF', shell3: '#0044FF', 'shell-band1': '#0022AA', 'shell-band2': '#3355EE', 'shell-band3': '#5577FF', body1: '#2244CC', body2: '#4466DD', 'body-dark': '#001188', tentacle: '#AABBFF', ooze: '#4466FF', ooze2: '#6688FF', texture: '#001188' },
    // 8 - Purple
    { shell1: '#6600CC', shell2: '#AA44FF', shell3: '#8800FF', 'shell-band1': '#4400AA', 'shell-band2': '#9933EE', 'shell-band3': '#AA55FF', body1: '#7722CC', body2: '#9944DD', 'body-dark': '#440088', tentacle: '#CCAAFF', ooze: '#AA44FF', ooze2: '#BB66FF', texture: '#440088' },
    // 9 - Magenta
    { shell1: '#AA00CC', shell2: '#EE44FF', shell3: '#CC00FF', 'shell-band1': '#8800AA', 'shell-band2': '#DD33EE', 'shell-band3': '#EE55FF', body1: '#AA22CC', body2: '#CC44DD', 'body-dark': '#770088', tentacle: '#EECCFF', ooze: '#EE44FF', ooze2: '#EE66FF', texture: '#770088' },
    // A - Hot Pink
    { shell1: '#FF1493', shell2: '#FFD700', shell3: '#FF69B4', 'shell-band1': '#CC1177', 'shell-band2': '#FFAA00', 'shell-band3': '#FF85C2', body1: '#FF69B4', body2: '#FF85C2', 'body-dark': '#CC1177', tentacle: '#FFB6C1', ooze: '#FFD700', ooze2: '#FFCC44', texture: '#CC1177' },
    // B - Rose
    { shell1: '#CC0066', shell2: '#FF4499', shell3: '#FF0088', 'shell-band1': '#AA0055', 'shell-band2': '#EE3388', 'shell-band3': '#FF55AA', body1: '#CC2277', body2: '#DD4499', 'body-dark': '#880044', tentacle: '#FFAACC', ooze: '#FF4499', ooze2: '#FF66AA', texture: '#880044' },
    // C - Maroon
    { shell1: '#993333', shell2: '#DD7766', shell3: '#CC4444', 'shell-band1': '#772222', 'shell-band2': '#CC5544', 'shell-band3': '#DD8877', body1: '#994444', body2: '#AA6666', 'body-dark': '#662222', tentacle: '#DDBBBB', ooze: '#DD7766', ooze2: '#DD8877', texture: '#662222' },
    // D - Forest
    { shell1: '#336633', shell2: '#77AA77', shell3: '#448844', 'shell-band1': '#224422', 'shell-band2': '#669966', 'shell-band3': '#88BB88', body1: '#447744', body2: '#669966', 'body-dark': '#223322', tentacle: '#BBDDBB', ooze: '#77AA77', ooze2: '#88BB88', texture: '#223322' },
    // E - Slate
    { shell1: '#336666', shell2: '#77AAAA', shell3: '#448888', 'shell-band1': '#224444', 'shell-band2': '#669999', 'shell-band3': '#88BBBB', body1: '#447777', body2: '#669999', 'body-dark': '#223333', tentacle: '#BBDDDD', ooze: '#77AAAA', ooze2: '#88BBBB', texture: '#223333' },
    // F - Olive
    { shell1: '#666633', shell2: '#AAAA77', shell3: '#888844', 'shell-band1': '#444422', 'shell-band2': '#999966', 'shell-band3': '#BBBB88', body1: '#777744', body2: '#999966', 'body-dark': '#333322', tentacle: '#DDDDBB', ooze: '#AAAA77', ooze2: '#BBBB88', texture: '#333322' },
];

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '../views'));

app.use(express.static(path.join(__dirname, '../public')));
app.use(express.urlencoded({ extended: false }));

const db = new DatabaseManager();
const daemon = new DaemonRPC();
const wallet = new WalletRPC();
let raceManager = null;
let paymentMonitor = null;

// Shared template locals
function baseLocals(req) {
    const state = raceManager ? {
        currentBlock: daemon.lastBlockHeight,
        raceNumber: Math.floor(daemon.lastBlockHeight / config.game.cycleLength),
        cyclePos: daemon.lastBlockHeight % config.game.cycleLength,
        phase: (daemon.lastBlockHeight % config.game.cycleLength) < config.game.bettingBlocks ? 'betting' : 'racing',
        blocksRemaining: 0
    } : { currentBlock: 0, raceNumber: 0, cyclePos: 0, phase: 'betting', blocksRemaining: 0 };

    state.blocksRemaining = state.phase === 'betting'
        ? config.game.bettingBlocks - state.cyclePos
        : config.game.cycleLength - state.cyclePos;

    return {
        ...state,
        config: config.game,
        crypto: config.crypto,
        snailColors: SNAIL_COLORS,
        snailPalettes: SNAIL_PALETTES,
        hexChars: snailMovement.HEX_CHARS,
        formatAtomic,
        user: req.user || null
    };
}

async function startServer() {
    await db.initialize();

    app.use(createSessionMiddleware(db.pool));

    // Ensure user record for session
    app.use(async (req, res, next) => {
        try {
            if (!req.session.userId) {
                const result = await db.query(
                    `INSERT INTO users (session_id) VALUES ($1)
                     ON CONFLICT (session_id) DO UPDATE SET session_id = $1
                     RETURNING id`,
                    [req.sessionID]
                );
                req.session.userId = result.rows[0].id;
            }
            const user = await db.query('SELECT * FROM users WHERE id = $1', [req.session.userId]);
            req.user = user.rows[0] || null;
            next();
        } catch (err) {
            console.error('Session middleware error:', err.message);
            next();
        }
    });

    // Initialize services
    const walletReady = await wallet.initialize();
    if (!walletReady) {
        console.warn('Wallet RPC not available - payments will be disabled');
    }

    raceManager = new RaceManager(db, daemon, wallet, config);
    paymentMonitor = new PaymentMonitor(db, wallet);

    // --- ROUTES ---

    // Landing page
    app.get('/', async (req, res) => {
        try {
            const locals = baseLocals(req);
            locals.refreshInterval = 60;
            locals.pageTitle = 'WowRace - Blockchain Snail Racing';
            res.render('landing', locals);
        } catch (err) {
            console.error('Landing page error:', err.message);
            res.status(500).send('Server error');
        }
    });

    // Main game view
    app.get('/play', async (req, res) => {
        try {
            const locals = baseLocals(req);

            // Load current race
            const raceResult = await db.query(
                'SELECT * FROM races WHERE race_number = $1', [locals.raceNumber]
            );
            const race = raceResult.rows[0] || null;

            let bets = [];
            let blocks = [];
            let positions = snailMovement.initialPositions();
            let userBets = [];

            if (race) {
                const betsResult = await db.query('SELECT * FROM bets WHERE race_id = $1', [race.id]);
                bets = betsResult.rows;

                const blocksResult = await db.query(
                    'SELECT * FROM race_blocks WHERE race_id = $1 ORDER BY block_sequence', [race.id]
                );
                blocks = blocksResult.rows;

                if (blocks.length > 0) {
                    positions = blocks[blocks.length - 1].snail_positions;
                }

                userBets = bets.filter(b => b.user_id === locals.user?.id);
            }

            locals.race = race;
            locals.bets = bets;
            locals.blocks = blocks;
            locals.positions = positions;
            locals.userBets = userBets;
            locals.userBetSnails = userBets.map(b => b.snail);
            locals.zoom = parseInt(req.query.zoom) || 2;
            locals.refreshInterval = locals.phase === 'racing' ? 15 : 30;
            locals.betAmountDisplay = formatAtomic(config.game.betAmount, config.crypto.decimals);
            locals.error = req.query.error || null;
            locals.success = req.query.paid ? 'Payment confirmed! Your bets are locked in.' : null;
            locals.addressSet = req.query.address_set ? true : false;
            locals.sessionRecovered = req.query.session_recovered ? true : false;
            locals.pageTitle = 'WowRace - Play';

            res.render('play', locals);
        } catch (err) {
            console.error('Play page error:', err.message);
            res.status(500).send('Server error');
        }
    });

    // Submit bet
    app.post('/play/bet', async (req, res) => {
        try {
            let snails = req.body.snails;
            if (!snails) return res.redirect('/play?error=no_snails');
            if (!Array.isArray(snails)) snails = [snails];
            const validSnails = snails.filter(s => /^[0-9a-f]$/i.test(s)).map(s => s.toLowerCase());

            if (validSnails.length === 0) return res.redirect('/play?error=no_snails');

            // Require payout address before allowing bets
            if (!req.user?.payout_address) {
                return res.redirect('/play?error=no_address');
            }

            // Verify betting phase
            const currentBlock = daemon.lastBlockHeight;
            const cyclePos = currentBlock % config.game.cycleLength;
            if (cyclePos >= config.game.bettingBlocks) {
                return res.redirect('/play?error=betting_closed');
            }

            const raceNumber = Math.floor(currentBlock / config.game.cycleLength);
            const raceResult = await db.query('SELECT * FROM races WHERE race_number = $1', [raceNumber]);
            const race = raceResult.rows[0];
            if (!race) return res.redirect('/play?error=no_race');

            // Reserve snails atomically via UNIQUE constraint
            const betAmount = Number(config.game.betAmount);
            let reservedBetIds;
            try {
                reservedBetIds = await db.withTransaction(async (client) => {
                    const ids = [];
                    for (const s of validSnails) {
                        const result = await client.query(
                            `INSERT INTO bets (race_id, user_id, snail, amount, is_house, payment_id)
                             VALUES ($1, $2, $3, $4, FALSE, NULL)
                             ON CONFLICT (race_id, snail) DO NOTHING
                             RETURNING id`,
                            [race.id, req.user.id, s, betAmount]
                        );
                        if (result.rows.length === 0) {
                            throw new Error('SNAIL_TAKEN');
                        }
                        ids.push(result.rows[0].id);
                    }
                    return ids;
                });
            } catch (txErr) {
                if (txErr.message === 'SNAIL_TAKEN') {
                    return res.redirect('/play?error=snail_taken');
                }
                throw txErr;
            }

            // Create subaddress
            const totalAmount = betAmount * validSnails.length;
            const label = `race_${raceNumber}_user_${req.user.id}_${Date.now()}`;
            const sub = await wallet.createSubaddress(label);

            // Create payment record
            const payment = await db.query(
                `INSERT INTO payments (user_id, race_id, subaddress, address_index, expected_amount, snails)
                 VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
                [req.user.id, race.id, sub.address, sub.addressIndex, totalAmount, validSnails.join(',')]
            );

            // Link reserved bets to payment
            for (const betId of reservedBetIds) {
                await db.query(
                    'UPDATE bets SET payment_id = $2 WHERE id = $1',
                    [betId, payment.rows[0].id]
                );
            }

            res.redirect('/play/pay/' + payment.rows[0].id);
        } catch (err) {
            console.error('Bet submission error:', err.message);
            res.redirect('/play?error=server_error');
        }
    });

    // Payment page
    app.get('/play/pay/:payId', async (req, res) => {
        try {
            const payResult = await db.query('SELECT * FROM payments WHERE id = $1', [req.params.payId]);
            const payment = payResult.rows[0];

            if (!payment || payment.user_id !== req.user?.id) {
                return res.redirect('/play');
            }

            // Check status on each refresh
            if (payment.status === 'pending') {
                const status = await paymentMonitor.checkPendingPayment(payment.id);
                if (status === 'confirmed') {
                    return res.redirect('/play?paid=1');
                }
                if (status === 'expired') {
                    return res.redirect('/play?error=payment_expired');
                }
                if (status === 'refund_needed') {
                    return res.redirect('/play?error=snail_conflict');
                }
            } else if (payment.status === 'confirmed') {
                return res.redirect('/play?paid=1');
            } else if (payment.status === 'refund_needed') {
                return res.redirect('/play?error=snail_conflict');
            }

            const qrDataUrl = await generatePaymentQR(
                payment.subaddress,
                payment.expected_amount,
                config.crypto.type,
                'WowRace bet'
            );

            const locals = baseLocals(req);
            locals.payment = payment;
            locals.qrDataUrl = qrDataUrl;
            locals.amountDisplay = formatAtomic(payment.expected_amount, config.crypto.decimals);
            locals.snails = payment.snails.split(',');
            locals.refreshInterval = 10;
            locals.pageTitle = 'WowRace - Payment';

            res.render('pay', locals);
        } catch (err) {
            console.error('Payment page error:', err.message);
            res.redirect('/play?error=server_error');
        }
    });

    // Set payout address (also handles session recovery for Tor users)
    app.post('/play/address', async (req, res) => {
        try {
            if (!req.user) {
                console.error('Address set error: no user in session');
                return res.redirect('/play?error=session_error');
            }

            const address = (req.body.address || '').trim();
            if (!address) return res.redirect('/play?error=invalid_address');

            let validation;
            try {
                validation = await wallet.validateAddress(address);
            } catch (walletErr) {
                console.error('Wallet validation RPC error:', walletErr.message);
                // If wallet is down, skip validation and accept the address
                // (better to accept a bad address than block all users)
                validation = { valid: true };
            }
            if (!validation.valid) {
                return res.redirect('/play?error=invalid_address');
            }

            // Check if this address belongs to an existing user (session recovery)
            const existingUser = await db.query(
                'SELECT id FROM users WHERE payout_address = $1 AND id != $2',
                [address, req.user.id]
            );

            if (existingUser.rows.length > 0) {
                // Recover: point current session at the existing user
                const oldUserId = existingUser.rows[0].id;
                // Delete the new orphaned user FIRST to free up the session_id
                // (no bets yet since address wasn't set)
                await db.query('DELETE FROM users WHERE id = $1', [req.user.id]);
                // Now update session_id on the old user to claim it with this session
                await db.query(
                    'UPDATE users SET session_id = $2 WHERE id = $1',
                    [oldUserId, req.sessionID]
                );
                req.session.userId = oldUserId;
                return res.redirect('/play?session_recovered=1');
            }

            await db.query('UPDATE users SET payout_address = $2 WHERE id = $1', [req.user.id, address]);
            res.redirect('/play?address_set=1');
        } catch (err) {
            console.error('Address set error:', err.message, err.stack);
            res.redirect('/play?error=server_error');
        }
    });

    // View specific race
    app.get('/race/:num', async (req, res) => {
        try {
            const raceResult = await db.query(
                'SELECT * FROM races WHERE race_number = $1', [parseInt(req.params.num)]
            );
            const race = raceResult.rows[0];
            if (!race) return res.redirect('/results');

            const betsResult = await db.query('SELECT * FROM bets WHERE race_id = $1', [race.id]);
            const blocksResult = await db.query(
                'SELECT * FROM race_blocks WHERE race_id = $1 ORDER BY block_sequence', [race.id]
            );

            const positions = blocksResult.rows.length > 0
                ? blocksResult.rows[blocksResult.rows.length - 1].snail_positions
                : snailMovement.initialPositions();

            const userBets = betsResult.rows.filter(b => b.user_id === req.user?.id);

            const locals = baseLocals(req);
            locals.race = race;
            locals.bets = betsResult.rows;
            locals.blocks = blocksResult.rows;
            locals.positions = positions;
            locals.userBets = userBets;
            locals.userBetSnails = userBets.map(b => b.snail);
            locals.zoom = parseInt(req.query.zoom) || 2;
            locals.refreshInterval = race.status === 'racing' ? 15 : 0;
            locals.pageTitle = `WowRace - Race #${race.race_number}`;

            res.render('race', locals);
        } catch (err) {
            console.error('Race view error:', err.message);
            res.status(500).send('Server error');
        }
    });

    // Results page
    app.get('/results', async (req, res) => {
        try {
            const page = parseInt(req.query.page) || 1;
            const limit = 20;
            const offset = (page - 1) * limit;

            const racesResult = await db.query(
                "SELECT * FROM races WHERE status = 'finished' ORDER BY race_number DESC LIMIT $1 OFFSET $2",
                [limit, offset]
            );

            const countResult = await db.query("SELECT COUNT(*) FROM races WHERE status = 'finished'");
            const totalPages = Math.ceil(parseInt(countResult.rows[0].count) / limit);

            const locals = baseLocals(req);
            locals.races = racesResult.rows;
            locals.page = page;
            locals.totalPages = totalPages;
            locals.refreshInterval = 0;
            locals.pageTitle = 'WowRace - Results';

            res.render('results', locals);
        } catch (err) {
            console.error('Results page error:', err.message);
            res.status(500).send('Server error');
        }
    });

    // Leaderboard / Loserboard
    app.get('/leaderboard', async (req, res) => {
        try {
            const locals = baseLocals(req);
            const tab = req.query.tab === 'losers' ? 'losers' : 'winners';

            let rows;
            if (tab === 'winners') {
                const result = await db.query(`
                    SELECT
                        u.id, u.payout_address, u.total_won, u.total_wagered,
                        COUNT(DISTINCT b.id) FILTER (
                            WHERE b.is_house = false AND r.status = 'finished' AND b.snail = ANY(string_to_array(r.winner_snail, ','))
                        ) AS win_count,
                        (SELECT b2.snail FROM bets b2
                         WHERE b2.user_id = u.id AND (b2.is_house = false OR b2.is_house IS NULL)
                         GROUP BY b2.snail ORDER BY COUNT(*) DESC LIMIT 1
                        ) AS favorite_snail
                    FROM users u
                    LEFT JOIN bets b ON b.user_id = u.id AND (b.is_house = false OR b.is_house IS NULL)
                    LEFT JOIN races r ON r.id = b.race_id
                    WHERE u.payout_address IS NOT NULL AND u.total_won > 0
                    GROUP BY u.id
                    ORDER BY u.total_won DESC
                    LIMIT 50
                `);
                rows = result.rows;
            } else {
                const result = await db.query(`
                    SELECT u.id, u.payout_address, u.total_wagered, u.total_won,
                           (u.total_wagered - u.total_won) AS net_loss
                    FROM users u
                    WHERE u.payout_address IS NOT NULL AND u.total_wagered > u.total_won
                    ORDER BY (u.total_wagered - u.total_won) DESC
                    LIMIT 50
                `);
                rows = result.rows;
            }

            locals.tab = tab;
            locals.rows = rows;
            locals.refreshInterval = 0;
            locals.pageTitle = tab === 'winners' ? 'WowRace - Leaderboard' : 'WowRace - Loserboard';
            res.render('leaderboard', locals);
        } catch (err) {
            console.error('Leaderboard error:', err.message);
            res.status(500).send('Server error');
        }
    });

    // Player stats
    app.get('/stats', async (req, res) => {
        try {
            const locals = baseLocals(req);
            const address = (req.query.address || '').trim();

            if (!address) {
                locals.statsUser = null;
                locals.lookupAddress = req.user?.payout_address || '';
                locals.refreshInterval = 0;
                locals.pageTitle = 'WowRace - Player Stats';
                locals.error = req.query.error || null;
                return res.render('stats', locals);
            }

            const userResult = await db.query(
                'SELECT * FROM users WHERE payout_address = $1', [address]
            );
            if (userResult.rows.length === 0) {
                return res.redirect('/stats?error=not_found');
            }

            const statsUser = userResult.rows[0];

            // Bet aggregates
            const betStatsResult = await db.query(`
                SELECT
                    COUNT(DISTINCT b.race_id) AS races_bet,
                    COUNT(b.id) AS total_bets,
                    COUNT(b.id) FILTER (WHERE r.status = 'finished' AND b.snail = ANY(string_to_array(r.winner_snail, ','))) AS wins,
                    COUNT(b.id) FILTER (WHERE r.status = 'finished' AND NOT b.snail = ANY(string_to_array(r.winner_snail, ','))) AS losses
                FROM bets b
                JOIN races r ON r.id = b.race_id
                WHERE b.user_id = $1 AND (b.is_house = false OR b.is_house IS NULL)
            `, [statsUser.id]);

            // Favorite snail
            const favResult = await db.query(`
                SELECT snail, COUNT(*) AS cnt FROM bets
                WHERE user_id = $1 AND (is_house = false OR is_house IS NULL)
                GROUP BY snail ORDER BY cnt DESC LIMIT 1
            `, [statsUser.id]);

            // Streak (per-race: win if ANY bet in that race won)
            const streakResult = await db.query(`
                SELECT r.race_number, BOOL_OR(b.snail = ANY(string_to_array(r.winner_snail, ','))) AS race_won
                FROM bets b
                JOIN races r ON r.id = b.race_id
                WHERE b.user_id = $1 AND (b.is_house = false OR b.is_house IS NULL) AND r.status = 'finished'
                GROUP BY r.race_number, r.id
                ORDER BY r.race_number DESC
            `, [statsUser.id]);

            let streakType = null;
            let streakCount = 0;
            for (const row of streakResult.rows) {
                const won = row.race_won;
                if (streakType === null) {
                    streakType = won ? 'W' : 'L';
                    streakCount = 1;
                } else if ((won && streakType === 'W') || (!won && streakType === 'L')) {
                    streakCount++;
                } else {
                    break;
                }
            }

            // Recent bets
            const recentResult = await db.query(`
                SELECT b.snail, b.amount, r.race_number, r.winner_snail, r.finished_at,
                       (b.snail = ANY(string_to_array(r.winner_snail, ','))) AS is_win
                FROM bets b
                JOIN races r ON r.id = b.race_id
                WHERE b.user_id = $1 AND (b.is_house = false OR b.is_house IS NULL) AND r.status = 'finished'
                ORDER BY r.race_number DESC
                LIMIT 20
            `, [statsUser.id]);

            locals.statsUser = statsUser;
            locals.address = address;
            locals.betStats = betStatsResult.rows[0];
            locals.favoriteSnail = favResult.rows.length > 0 ? favResult.rows[0].snail : null;
            locals.streakType = streakType;
            locals.streakCount = streakCount;
            locals.recentBets = recentResult.rows;
            locals.refreshInterval = 0;
            locals.pageTitle = 'WowRace - Player Stats';
            locals.error = null;
            res.render('stats', locals);
        } catch (err) {
            console.error('Stats page error:', err.message);
            res.status(500).send('Server error');
        }
    });

    // --- ADMIN ---

    function adminAuth(req, res, next) {
        if (!config.admin.password) return res.status(403).send('Admin not configured');
        if (req.session.isAdmin) return next();
        res.redirect('/admin/login');
    }

    app.get('/admin/login', (req, res) => {
        if (!config.admin.password) return res.status(403).send('Admin not configured');
        const locals = baseLocals(req);
        locals.pageTitle = 'Admin Login';
        locals.refreshInterval = 0;
        locals.loginError = req.query.error === '1';
        res.render('admin_login', locals);
    });

    app.post('/admin/login', (req, res) => {
        const input = req.body.password || '';
        const expected = config.admin.password || '';
        if (!expected) return res.status(403).send('Admin not configured');

        // Timing-safe comparison
        const inputBuf = Buffer.from(input);
        const expectedBuf = Buffer.from(expected);
        const match = inputBuf.length === expectedBuf.length &&
            crypto.timingSafeEqual(inputBuf, expectedBuf);

        if (match) {
            req.session.isAdmin = true;
            res.redirect('/admin');
        } else {
            res.redirect('/admin/login?error=1');
        }
    });

    app.get('/admin/logout', (req, res) => {
        req.session.isAdmin = false;
        res.redirect('/admin/login');
    });

    app.get('/admin', adminAuth, async (req, res) => {
        try {
            // Wallet balance
            const balance = await wallet.getBalance();

            // Recent payouts
            const payoutsResult = await db.query(
                `SELECT p.*, u.payout_address, r.race_number
                 FROM payouts p
                 LEFT JOIN users u ON p.user_id = u.id
                 LEFT JOIN races r ON p.race_id = r.id
                 ORDER BY p.created_at DESC LIMIT 25`
            );

            // Race stats
            const raceStats = await db.query(`
                SELECT
                    COUNT(*) FILTER (WHERE status = 'finished') as finished,
                    COUNT(*) FILTER (WHERE status = 'racing') as racing,
                    COUNT(*) FILTER (WHERE status = 'betting') as betting
                FROM races
            `);

            // Bet stats
            const betStats = await db.query(`
                SELECT
                    COUNT(*) as total_bets,
                    COUNT(*) FILTER (WHERE is_house = true) as house_bets,
                    COUNT(*) FILTER (WHERE is_house = false OR is_house IS NULL) as player_bets
                FROM bets
            `);

            // Payout stats
            const payoutStats = await db.query(`
                SELECT
                    COUNT(*) as total,
                    COUNT(*) FILTER (WHERE status = 'completed') as completed,
                    COUNT(*) FILTER (WHERE status = 'pending') as pending,
                    COUNT(*) FILTER (WHERE status = 'failed') as failed,
                    COALESCE(SUM(amount) FILTER (WHERE status = 'completed'), 0) as total_paid
                FROM payouts
            `);

            // Active users (with payout address set)
            const userStats = await db.query(`
                SELECT
                    COUNT(*) as total_users,
                    COUNT(*) FILTER (WHERE payout_address IS NOT NULL) as with_address
                FROM users
            `);

            // Pending payments
            const pendingPayments = await db.query(
                `SELECT p.*, u.payout_address as user_address, r.race_number
                 FROM payments p
                 LEFT JOIN users u ON p.user_id = u.id
                 LEFT JOIN races r ON p.race_id = r.id
                 WHERE p.status = 'pending'
                 ORDER BY p.created_at DESC LIMIT 10`
            );

            const locals = baseLocals(req);
            locals.pageTitle = 'WowRace Admin';
            locals.refreshInterval = 30;
            locals.walletBalance = balance;
            locals.payouts = payoutsResult.rows;
            locals.raceStats = raceStats.rows[0];
            locals.betStats = betStats.rows[0];
            locals.payoutStats = payoutStats.rows[0];
            locals.userStats = userStats.rows[0];
            locals.pendingPayments = pendingPayments.rows;
            locals.daemonStatus = daemon.getStatus();
            locals.walletStatus = wallet.getHealthStatus();

            res.render('admin', locals);
        } catch (err) {
            console.error('Admin page error:', err.message);
            res.status(500).send('Admin error: ' + err.message);
        }
    });

    // Health check
    app.get('/health', async (req, res) => {
        const dbHealth = await db.healthCheck();
        const walletHealth = wallet.getHealthStatus();
        const daemonStatus = daemon.getStatus();

        res.json({
            status: dbHealth.status === 'healthy' ? 'ok' : 'degraded',
            database: dbHealth,
            wallet: walletHealth,
            daemon: daemonStatus,
            currentBlock: daemon.lastBlockHeight
        });
    });

    // Start game loop (awaits to determine starting block before polling)
    await raceManager.start();

    // Payout processor (every 60s)
    setInterval(() => raceManager.processPendingPayouts(), 60000);

    app.listen(config.port, () => {
        console.log(`WowRace running on port ${config.port}`);
    });
}

startServer().catch(err => {
    console.error('Failed to start:', err);
    process.exit(1);
});
