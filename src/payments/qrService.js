const QRCode = require('qrcode');
const config = require('../config');

/**
 * Format atomic units to display amount.
 * e.g. 100000000000 with 11 decimals → "1.00000000000"
 */
function formatAtomic(atomicAmount, decimals, displayDecimals) {
    if (typeof atomicAmount === 'bigint') {
        atomicAmount = Number(atomicAmount);
    }
    const divisor = Math.pow(10, decimals);
    const dp = typeof displayDecimals === 'number' ? displayDecimals : decimals;
    return (atomicAmount / divisor).toFixed(dp);
}

/**
 * Generate a QR code as a data URL for embedding in <img> tags.
 */
async function generatePaymentQR(address, amount, cryptoType, description) {
    const decimals = config.crypto.decimals;
    const displayAmount = formatAtomic(amount, decimals)
        .replace(/0+$/, '')
        .replace(/\.$/, '');
    const scheme = cryptoType && cryptoType.toUpperCase() === 'WOW' ? 'wownero' : 'monero';
    const uri = `${scheme}:${address}?tx_amount=${displayAmount}`;

    const dataUrl = await QRCode.toDataURL(uri, {
        errorCorrectionLevel: 'M',
        margin: 2,
        width: 256,
        color: { dark: '#000000', light: '#ffffff' }
    });

    return dataUrl;
}

module.exports = { generatePaymentQR, formatAtomic };
