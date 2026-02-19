const HEX_CHARS = '0123456789abcdef';

/**
 * Circular distance on a hex wheel (0-15 wrapping).
 * Max distance is 8.
 */
function circularHexDistance(a, b) {
    const diff = Math.abs(a - b);
    return Math.min(diff, 16 - diff);
}

/**
 * Movement delta based on circular hex distance:
 *   d=0: +3 | d=1-2: +2 | d=3-4: +1 | d=5-6: 0 | d=7-8: -1
 */
function movementForDistance(distance) {
    if (distance === 0) return 3;
    if (distance <= 2) return 2;
    if (distance <= 4) return 1;
    if (distance <= 6) return 0;
    return -1;
}

/**
 * Calculate new positions for all 16 snails given a block hash last char.
 */
function calculateMovements(hashLastChar, currentPositions, maxRing = 16) {
    const h = parseInt(hashLastChar, 16);
    const newPositions = {};

    for (let i = 0; i < 16; i++) {
        const snailChar = HEX_CHARS[i];
        const currentRing = currentPositions[snailChar] || 0;
        const dist = circularHexDistance(i, h);
        const delta = movementForDistance(dist);
        newPositions[snailChar] = Math.max(0, Math.min(maxRing, currentRing + delta));
    }

    return newPositions;
}

/**
 * Check if any snails have reached the finish ring.
 * Returns array of winning snail chars, or null if none.
 */
function checkWinner(positions, maxRing = 16) {
    const winners = [];
    for (const [snail, ring] of Object.entries(positions)) {
        if (ring >= maxRing) winners.push(snail);
    }
    return winners.length > 0 ? winners : null;
}

/**
 * Determine the furthest snail(s) after all race blocks.
 * Returns array of all snails tied for first place.
 */
function determineFurthestSnail(raceBlocks) {
    if (!raceBlocks || raceBlocks.length === 0) return ['0'];

    const lastPositions = raceBlocks[raceBlocks.length - 1].snail_positions;

    // Find the maximum ring
    let maxRing = -1;
    for (const ring of Object.values(lastPositions)) {
        if (ring > maxRing) maxRing = ring;
    }

    // Return all snails at that ring
    const winners = [];
    for (const [snail, ring] of Object.entries(lastPositions)) {
        if (ring === maxRing) winners.push(snail);
    }

    return winners;
}

/**
 * Initial positions: all snails at ring 0 (center).
 */
function initialPositions() {
    const pos = {};
    for (const c of HEX_CHARS) pos[c] = 0;
    return pos;
}

module.exports = {
    HEX_CHARS,
    circularHexDistance,
    movementForDistance,
    calculateMovements,
    checkWinner,
    determineFurthestSnail,
    initialPositions
};
