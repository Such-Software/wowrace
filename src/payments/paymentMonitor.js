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

        await this.db.withTransaction(async (client) => {
            // Bets were already reserved at bet time — just confirm payment
            await client.query(
                "UPDATE payments SET status = 'confirmed', received_amount = $2, tx_hash = $3, confirmed_at = NOW() WHERE id = $1",
                [payment.id, status.totalReceived, status.txHash]
            );
            await client.query(
                'UPDATE users SET total_wagered = total_wagered + $2 WHERE id = $1',
                [payment.user_id, payment.expected_amount]
            );
        });

        return [];
    }
}

module.exports = PaymentMonitor;
