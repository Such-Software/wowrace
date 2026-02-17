/**
 * Fixed multiplier payout strategy.
 * Winner gets betAmount * multiplier. House wins if a house-betted snail wins.
 */
class FixedMultiplierPayout {
    constructor(betAmount, multiplier) {
        this.betAmount = betAmount;       // BigInt
        this.multiplier = multiplier;     // Number
    }

    calculate(winnerSnail, bets) {
        const winningBet = bets.find(b => b.snail === winnerSnail && !b.is_house);
        if (!winningBet) return [];  // House won, no payout

        return [{
            bet: winningBet,
            amount: Number(this.betAmount) * this.multiplier
        }];
    }
}

module.exports = { FixedMultiplierPayout };
