-- WowRace initial schema

-- Session store for connect-pg-simple
CREATE TABLE IF NOT EXISTS "session" (
    "sid" VARCHAR NOT NULL COLLATE "default",
    "sess" JSON NOT NULL,
    "expire" TIMESTAMP(6) NOT NULL,
    CONSTRAINT "session_pkey" PRIMARY KEY ("sid")
);
CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON "session" ("expire");

-- Users (session-based, no login)
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    session_id VARCHAR(255) UNIQUE NOT NULL,
    payout_address VARCHAR(120),
    total_wagered BIGINT DEFAULT 0,
    total_won BIGINT DEFAULT 0,
    created_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_users_session ON users(session_id);

-- Races
CREATE TABLE IF NOT EXISTS races (
    id SERIAL PRIMARY KEY,
    race_number INT UNIQUE NOT NULL,
    start_block INT NOT NULL,
    race_start_block INT NOT NULL,
    status VARCHAR(20) DEFAULT 'betting'
        CHECK (status IN ('betting', 'racing', 'finished')),
    winner_snail VARCHAR(32),
    winning_block INT,
    created_at TIMESTAMP DEFAULT NOW(),
    finished_at TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_races_number ON races(race_number);
CREATE INDEX IF NOT EXISTS idx_races_status ON races(status);

-- Race blocks (one row per block in the racing phase)
CREATE TABLE IF NOT EXISTS race_blocks (
    id SERIAL PRIMARY KEY,
    race_id INT NOT NULL REFERENCES races(id) ON DELETE CASCADE,
    block_height INT NOT NULL,
    block_hash VARCHAR(64) NOT NULL,
    hash_last_char CHAR(1) NOT NULL,
    snail_positions JSONB NOT NULL,
    block_sequence INT NOT NULL,
    created_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(race_id, block_height)
);
CREATE INDEX IF NOT EXISTS idx_race_blocks_race ON race_blocks(race_id);

-- Bets
CREATE TABLE IF NOT EXISTS bets (
    id SERIAL PRIMARY KEY,
    race_id INT NOT NULL REFERENCES races(id) ON DELETE CASCADE,
    user_id INT REFERENCES users(id) ON DELETE SET NULL,
    snail CHAR(1) NOT NULL,
    amount BIGINT NOT NULL,
    is_house BOOLEAN DEFAULT FALSE,
    payment_id INT,
    created_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(race_id, snail)
);
CREATE INDEX IF NOT EXISTS idx_bets_race ON bets(race_id);
CREATE INDEX IF NOT EXISTS idx_bets_user ON bets(user_id);

-- Payments (incoming from users)
CREATE TABLE IF NOT EXISTS payments (
    id SERIAL PRIMARY KEY,
    user_id INT REFERENCES users(id) ON DELETE SET NULL,
    race_id INT REFERENCES races(id) ON DELETE SET NULL,
    subaddress VARCHAR(120) NOT NULL,
    address_index INT NOT NULL DEFAULT 0,
    expected_amount BIGINT NOT NULL,
    received_amount BIGINT DEFAULT 0,
    status VARCHAR(20) DEFAULT 'pending'
        CHECK (status IN ('pending', 'confirmed', 'expired', 'refund_needed')),
    tx_hash VARCHAR(64),
    snails VARCHAR(32) NOT NULL,
    created_at TIMESTAMP DEFAULT NOW(),
    confirmed_at TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);
CREATE INDEX IF NOT EXISTS idx_payments_user ON payments(user_id);

-- Payouts (outgoing to winners)
CREATE TABLE IF NOT EXISTS payouts (
    id SERIAL PRIMARY KEY,
    user_id INT REFERENCES users(id) ON DELETE SET NULL,
    race_id INT REFERENCES races(id) ON DELETE SET NULL,
    bet_id INT REFERENCES bets(id) ON DELETE SET NULL,
    amount BIGINT NOT NULL,
    payout_address VARCHAR(120) NOT NULL,
    status VARCHAR(20) DEFAULT 'pending'
        CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
    tx_hash VARCHAR(64),
    created_at TIMESTAMP DEFAULT NOW(),
    processed_at TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_payouts_status ON payouts(status);
CREATE INDEX IF NOT EXISTS idx_payouts_user ON payouts(user_id);
