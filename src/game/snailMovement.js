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
 * Check if any snail has reached the finish ring.
 * Returns the winning snail char or null.
 */
function checkWinner(positions, maxRing = 16) {
    for (const [snail, ring] of Object.entries(positions)) {
        if (ring >= maxRing) return snail;
    }
    return null;
}

/**
 * Determine the furthest snail after all race blocks.
 * Ties broken by who reached their final position earliest.
 */
function determineFurthestSnail(raceBlocks) {
    if (!raceBlocks || raceBlocks.length === 0) return '0';

    const lastPositions = raceBlocks[raceBlocks.length - 1].snail_positions;

    let bestSnail = null;
    let bestRing = -1;
    let bestReachedAt = Infinity;

    for (const [snail, ring] of Object.entries(lastPositions)) {
        if (ring > bestRing) {
            // Find when this snail first reached this ring
            let reachedAt = raceBlocks.length - 1;
            for (let i = 0; i < raceBlocks.length; i++) {
                if ((raceBlocks[i].snail_positions[snail] || 0) >= ring) {
                    reachedAt = i;
                    break;
                }
            }
            bestSnail = snail;
            bestRing = ring;
            bestReachedAt = reachedAt;
        } else if (ring === bestRing) {
            // Tie - check who got there first
            let reachedAt = raceBlocks.length - 1;
            for (let i = 0; i < raceBlocks.length; i++) {
                if ((raceBlocks[i].snail_positions[snail] || 0) >= ring) {
                    reachedAt = i;
                    break;
                }
            }
            if (reachedAt < bestReachedAt) {
                bestSnail = snail;
                bestRing = ring;
                bestReachedAt = reachedAt;
            }
        }
    }

    return bestSnail;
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
