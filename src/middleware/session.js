const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const config = require('../config');

module.exports = function createSessionMiddleware(pool) {
    return session({
        store: new PgSession({
            pool: pool,
            tableName: 'session',
            createTableIfMissing: false
        }),
        secret: config.session.secret,
        resave: false,
        saveUninitialized: true,
        cookie: {
            maxAge: config.session.maxAge,
            httpOnly: true,
            secure: false,       // Tor hidden services use HTTP
            sameSite: 'strict'
        },
        name: 'wowrace.sid'
    });
};
