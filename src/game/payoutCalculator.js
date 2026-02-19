/**
 * Fixed multiplier payout strategy.
 * Pot (betAmount * multiplier) is split equally among all tied winners.
 * House-owned winners take their share implicitly (not paid out).
 */
class FixedMultiplierPayout {
    constructor(betAmount, multiplier) {
        this.betAmount = betAmount;       // BigInt
        this.multiplier = multiplier;     // Number
    }

    calculate(winnerSnails, bets) {
        // Normalize to array
        const winners = Array.isArray(winnerSnails) ? winnerSnails : [winnerSnails];

        const totalPot = Number(this.betAmount) * this.multiplier;
        const perWinner = Math.floor(totalPot / winners.length);

        // Find all non-house winning bets
        const playerWinners = bets.filter(b => winners.includes(b.snail) && !b.is_house);
        if (playerWinners.length === 0) return [];

        return playerWinners.map(bet => ({
            bet,
            amount: perWinner
        }));
    }
}

module.exports = { FixedMultiplierPayout };
