const { Pool } = require('pg');
const fs = require('fs').promises;
const path = require('path');
const config = require('../config');

class DatabaseManager {
    constructor() {
        this.pool = null;
        this.connected = false;
    }

    async initialize() {
        const connected = await this.init();
        if (connected) {
            await this.runMigrations();
        }
    }

    async init() {
        try {
            this.pool = new Pool({
                host: config.db.host,
                port: config.db.port,
                database: config.db.name,
                user: config.db.user,
                password: config.db.password,
                max: 20,
                idleTimeoutMillis: 30000,
                connectionTimeoutMillis: 2000,
            });

            const client = await this.pool.connect();
            await client.query('SELECT NOW()');
            client.release();

            this.connected = true;
            console.log('Database connected');
            return true;
        } catch (error) {
            console.error('Database connection failed:', error.message);
            this.connected = false;
            return false;
        }
    }

    async runMigrations() {
        try {
            await this.pool.query(
                `CREATE TABLE IF NOT EXISTS schema_migrations (filename TEXT PRIMARY KEY, applied_at TIMESTAMP DEFAULT NOW())`
            );

            const migrationsPath = path.join(__dirname, 'migrations');
            const files = await fs.readdir(migrationsPath);
            const sqlFiles = files.filter(f => f.endsWith('.sql')).sort();

            for (const file of sqlFiles) {
                const existing = await this.pool.query(
                    'SELECT 1 FROM schema_migrations WHERE filename = $1', [file]
                );
                if (existing.rowCount > 0) continue;

                const filePath = path.join(migrationsPath, file);
                const sql = await fs.readFile(filePath, 'utf8');
                console.log(`Running migration: ${file}`);
                await this.pool.query(sql);
                await this.pool.query(
                    'INSERT INTO schema_migrations (filename) VALUES ($1)', [file]
                );
            }

            console.log('Migrations complete');
        } catch (error) {
            console.error('Migration failed:', error.message);
            throw error;
        }
    }

    async query(text, params = []) {
        if (!this.connected) throw new Error('Database not connected');
        return this.pool.query(text, params);
    }

    async getClient() {
        if (!this.connected) throw new Error('Database not connected');
        return this.pool.connect();
    }

    async withTransaction(callback) {
        const client = await this.getClient();
        try {
            await client.query('BEGIN');
            const result = await callback(client);
            await client.query('COMMIT');
            return result;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    async close() {
        if (this.pool) {
            await this.pool.end();
            this.connected = false;
        }
    }

    async healthCheck() {
        try {
            const result = await this.query('SELECT 1 as status, NOW() as timestamp');
            return { status: 'healthy', timestamp: result.rows[0].timestamp, connected: this.connected };
        } catch (error) {
            return { status: 'unhealthy', error: error.message, connected: false };
        }
    }
}

module.exports = DatabaseManager;
