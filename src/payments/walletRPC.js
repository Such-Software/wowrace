const axios = require('axios');
const config = require('../config');

class WalletRPC {
    constructor() {
        this.endpoint = config.wallet.endpoint;
        this.accountIndex = 0;
        this.isHealthy = false;
    }

    async initialize() {
        try {
            const response = await this.rpcCall('get_version');
            this.isHealthy = true;
            console.log('Wallet RPC connected, version:', response.result?.version || 'unknown');

            const heightResp = await this.rpcCall('get_height');
            console.log('Wallet height:', heightResp.result?.height || 0);

            return true;
        } catch (error) {
            this.isHealthy = false;
            console.error('Wallet RPC connection failed:', error.message);
            console.error('Make sure wownero-wallet-rpc is running on', this.endpoint);
            return false;
        }
    }

    async rpcCall(method, params = {}) {
        try {
            const response = await axios.post(`${this.endpoint}/json_rpc`, {
                jsonrpc: '2.0',
                id: '0',
                method,
                params
            }, {
                headers: { 'Content-Type': 'application/json' },
                timeout: 10000
            });

            if (response.data.error) {
                throw new Error(`Wallet RPC error (${method}): ${response.data.error.message}`);
            }

            return response.data;
        } catch (error) {
            if (error.message?.startsWith('Wallet RPC error')) throw error;
            throw new Error(`Wallet RPC call failed (${method}): ${error.message}`);
        }
    }

    async createSubaddress(label) {
        const response = await this.rpcCall('create_address', {
            account_index: this.accountIndex,
            label
        });

        return {
            address: response.result.address,
            addressIndex: response.result.address_index
        };
    }

    async checkPaymentStatus(subaddress, addressIndex) {
        try {
            const response = await this.rpcCall('get_transfers', {
                in: true,
                pending: true,
                failed: false,
                pool: true,
                account_index: this.accountIndex,
                subaddr_indices: [addressIndex]
            });

            let totalReceived = 0;
            let inMempool = false;
            let confirmed = false;
            let txHash = null;

            if (response.result?.pool?.length > 0) {
                for (const tx of response.result.pool) {
                    totalReceived += tx.amount;
                    inMempool = true;
                    txHash = tx.txid;
                }
            }

            if (response.result?.in?.length > 0) {
                for (const tx of response.result.in) {
                    totalReceived += tx.amount;
                    confirmed = true;
                    txHash = tx.txid;
                }
            }

            return { totalReceived, inMempool, confirmed, txHash };
        } catch (error) {
            console.error('Failed to check payment status:', error.message);
            return { totalReceived: 0, inMempool: false, confirmed: false, txHash: null };
        }
    }

    async sendPayout(address, amount) {
        const response = await this.rpcCall('transfer', {
            destinations: [{ amount, address }],
            account_index: this.accountIndex,
            priority: 1,
            get_tx_key: true
        });

        return {
            txHash: response.result.tx_hash,
            txKey: response.result.tx_key,
            fee: response.result.fee
        };
    }

    async validateAddress(address) {
        try {
            const response = await this.rpcCall('validate_address', {
                address: address.trim(),
                any_net_type: false
            });
            return {
                valid: response.result?.valid === true,
                integrated: response.result?.integrated === true,
                subaddress: response.result?.subaddress === true
            };
        } catch (error) {
            return { valid: false, error: error.message };
        }
    }

    async getBalance() {
        try {
            const response = await this.rpcCall('get_balance', {
                account_index: this.accountIndex
            });
            return {
                balance: response.result?.balance || 0,
                unlocked_balance: response.result?.unlocked_balance || 0
            };
        } catch (error) {
            return { balance: 0, unlocked_balance: 0, error: error.message };
        }
    }

    getHealthStatus() {
        return { healthy: this.isHealthy, endpoint: this.endpoint };
    }
}

module.exports = WalletRPC;
