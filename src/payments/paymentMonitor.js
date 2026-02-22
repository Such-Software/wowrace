class PaymentMonitor {
    constructor(db, walletRPC) {
        this.db = db;
        this.wallet = walletRPC;
    }

    /**
     * Check a pending payment's status (called on each meta-refresh page load).
     * Returns 'confirmed', 'expired', or 'pending'.
     */
    async checkPendingPayment(paymentId) {
        const result = await this.db.query('SELECT * FROM payments WHERE id = $1', [paymentId]);
        if (!result.rows[0]) return 'expired';

        const payment = result.rows[0];
        if (payment.status !== 'pending') return payment.status;

        // Check if race has moved past betting phase
        const race = await this.db.query('SELECT * FROM races WHERE id = $1', [payment.race_id]);
        if (race.rows[0]?.status !== 'betting') {
            await this.db.query(
                "UPDATE payments SET status = 'expired' WHERE id = $1",
                [paymentId]
            );
            return 'expired';
        }

        // Check wallet for incoming funds
        const status = await this.wallet.checkPaymentStatus(
            payment.subaddress,
            payment.address_index
        );

        if (status.totalReceived >= payment.expected_amount && (status.inMempool || status.confirmed)) {
            const failedSnails = await this.processConfirmedPayment(payment, status);
            if (failedSnails.length === payment.snails.split(',').length) {
                return 'refund_needed';
            }
            return 'confirmed';
        }

        return 'pending';
    }

    async processConfirmedPayment(payment, status) {
        const snails = payment.snails.split(',');
        const failedSnails = [];

        await this.db.withTransaction(async (client) => {
            // Link reserved bets to this confirmed payment
            for (const snail of snails) {
                const result = await client.query(
                    `UPDATE bets SET payment_id = $1
                     WHERE race_id = $2 AND user_id = $3 AND snail = $4 AND payment_id IS NULL
                     RETURNING id`,
                    [payment.id, payment.race_id, payment.user_id, snail.trim()]
                );
                if (result.rows.length === 0) {
                    failedSnails.push(snail.trim());
                }
            }

            if (failedSnails.length === snails.length) {
                // All reservations gone (race transitioned before payment detected)
                await client.query(
                    "UPDATE payments SET status = 'refund_needed', received_amount = $2, tx_hash = $3, confirmed_at = NOW() WHERE id = $1",
                    [payment.id, status.totalReceived, status.txHash]
                );
                console.log(`Payment ${payment.id}: all reservations cleaned up, flagged for refund`);
            } else {
                const linkedCount = snails.length - failedSnails.length;
                const actualAmount = Math.floor(payment.expected_amount / snails.length) * linkedCount;
                await client.query(
                    "UPDATE payments SET status = 'confirmed', received_amount = $2, tx_hash = $3, confirmed_at = NOW() WHERE id = $1",
                    [payment.id, status.totalReceived, status.txHash]
                );
                await client.query(
                    'UPDATE users SET total_wagered = total_wagered + $2 WHERE id = $1',
                    [payment.user_id, actualAmount]
                );
                if (failedSnails.length > 0) {
                    console.log(`Payment ${payment.id}: partial — ${linkedCount}/${snails.length} bets linked`);
                }
            }
        });

        return failedSnails;
    }
}

module.exports = PaymentMonitor;
