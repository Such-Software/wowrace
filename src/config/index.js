require('dotenv').config();

module.exports = {
    port: parseInt(process.env.PORT) || 5000,
    nodeEnv: process.env.NODE_ENV || 'production',

    db: {
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT) || 5432,
        name: process.env.DB_NAME || 'wowrace',
        user: process.env.DB_USER || 'wowrace',
        password: process.env.DB_PASSWORD
    },

    wallet: {
        endpoint: process.env.PRIMARY_WALLET_ENDPOINT || 'http://127.0.0.1:34570'
    },

    daemon: {
        primary: process.env.PRIMARY_RPC_ENDPOINT || 'http://127.0.0.1:34568',
        fallback: process.env.FALLBACK_RPC_ENDPOINT || 'http://127.0.0.1:34568',
        pollInterval: parseInt(process.env.RPC_POLL_INTERVAL) || 10000
    },

    game: {
        betAmount: BigInt(process.env.BET_AMOUNT || '100000000000'),   // 1 WOW
        payoutMultiplier: parseInt(process.env.PAYOUT_MULTIPLIER) || 14,
        cycleLength: parseInt(process.env.CYCLE_LENGTH) || 20,
        bettingBlocks: parseInt(process.env.BETTING_BLOCKS) || 10,
        racingBlocks: parseInt(process.env.RACING_BLOCKS) || 10,
        maxRing: 16
    },

    session: {
        secret: process.env.SESSION_SECRET || 'change-me-in-production',
        maxAge: 30 * 24 * 60 * 60 * 1000  // 30 days
    },

    admin: {
        password: process.env.ADMIN_PASSWORD || null
    },

    crypto: {
        type: process.env.CRYPTO_TYPE || 'WOW',
        decimals: parseInt(process.env.CURRENCY_DECIMALS) || 11
    }
};
