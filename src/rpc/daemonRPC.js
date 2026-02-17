const axios = require('axios');
const config = require('../config');

class DaemonRPC {
    constructor() {
        this.primaryEndpoint = config.daemon.primary;
        this.fallbackEndpoint = config.daemon.fallback;
        this.currentEndpoint = this.primaryEndpoint;
        this.failoverActive = false;
        this.lastBlockHeight = 0;
        this.consecutiveFailures = 0;
        this.maxFailures = 3;
    }

    async makeRPCCall(method, params = {}) {
        const request = {
            jsonrpc: '2.0',
            id: '0',
            method,
            params
        };

        try {
            const response = await axios.post(
                `${this.currentEndpoint}/json_rpc`,
                request,
                { headers: { 'Content-Type': 'application/json' }, timeout: 10000 }
            );

            if (response.data.error) {
                throw new Error(`RPC Error: ${response.data.error.message}`);
            }

            this.consecutiveFailures = 0;

            if (this.failoverActive && this.currentEndpoint !== this.primaryEndpoint) {
                this.currentEndpoint = this.primaryEndpoint;
                this.failoverActive = false;
            }

            return response.data.result;
        } catch (error) {
            this.consecutiveFailures++;

            if (this.consecutiveFailures >= this.maxFailures && !this.failoverActive) {
                return this.tryFailover(method, params);
            }

            throw error;
        }
    }

    async tryFailover(method, params) {
        if (this.currentEndpoint === this.fallbackEndpoint) {
            throw new Error('Both primary and fallback RPC endpoints failed');
        }

        console.log('Attempting RPC failover to backup endpoint');
        this.currentEndpoint = this.fallbackEndpoint;
        this.failoverActive = true;
        this.consecutiveFailures = 0;

        try {
            const response = await axios.post(
                `${this.currentEndpoint}/json_rpc`,
                { jsonrpc: '2.0', id: '0', method, params },
                { headers: { 'Content-Type': 'application/json' }, timeout: 10000 }
            );

            if (response.data.error) {
                throw new Error(`RPC Error: ${response.data.error.message}`);
            }

            return response.data.result;
        } catch (error) {
            throw new Error('Both primary and fallback RPC endpoints failed');
        }
    }

    async getBlockHeight() {
        try {
            const result = await this.makeRPCCall('getblockcount');
            // getblockcount returns total count (height + 1), subtract 1 for actual top block height
            const height = result.count - 1;
            this.lastBlockHeight = height;
            return height;
        } catch (error) {
            console.error('Failed to get block height:', error.message);
            return this.lastBlockHeight;
        }
    }

    async getBlockHash(height) {
        try {
            const result = await this.makeRPCCall('get_block', { height });
            return result.block_header.hash;
        } catch (error) {
            // Don't spam logs for blocks that haven't been mined yet
            if (!error.message.includes('greater than')) {
                console.error(`Failed to get block hash at ${height}:`, error.message);
            }
            throw error;
        }
    }

    async getBlockByHeight(height) {
        return this.makeRPCCall('get_block', { height });
    }

    getStatus() {
        return {
            currentEndpoint: this.currentEndpoint,
            failoverActive: this.failoverActive,
            lastBlockHeight: this.lastBlockHeight
        };
    }
}

module.exports = DaemonRPC;
