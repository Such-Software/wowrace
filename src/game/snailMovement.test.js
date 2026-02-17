const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
    circularHexDistance,
    movementForDistance,
    calculateMovements,
    checkWinner,
    determineFurthestSnail,
    initialPositions
} = require('./snailMovement');

describe('circularHexDistance', () => {
    it('same char = distance 0', () => {
        assert.equal(circularHexDistance(0, 0), 0);
        assert.equal(circularHexDistance(10, 10), 0); // A-A
    });

    it('adjacent chars = distance 1', () => {
        assert.equal(circularHexDistance(0, 1), 1);
        assert.equal(circularHexDistance(15, 0), 1); // F wraps to 0
    });

    it('opposite on wheel = distance 8', () => {
        assert.equal(circularHexDistance(0, 8), 8);
        assert.equal(circularHexDistance(4, 12), 8);
    });

    it('wraps correctly', () => {
        assert.equal(circularHexDistance(0, 15), 1); // 0 to F
        assert.equal(circularHexDistance(1, 14), 3); // 1 to E
        assert.equal(circularHexDistance(10, 4), 6); // A to 4
    });
});

describe('movementForDistance', () => {
    it('d=0 gives +3', () => assert.equal(movementForDistance(0), 3));
    it('d=1 gives +2', () => assert.equal(movementForDistance(1), 2));
    it('d=2 gives +2', () => assert.equal(movementForDistance(2), 2));
    it('d=3 gives +1', () => assert.equal(movementForDistance(3), 1));
    it('d=4 gives +1', () => assert.equal(movementForDistance(4), 1));
    it('d=5 gives 0', () => assert.equal(movementForDistance(5), 0));
    it('d=6 gives 0', () => assert.equal(movementForDistance(6), 0));
    it('d=7 gives -1', () => assert.equal(movementForDistance(7), -1));
    it('d=8 gives -1', () => assert.equal(movementForDistance(8), -1));
});

describe('calculateMovements', () => {
    it('exact match snail gets +3', () => {
        const pos = initialPositions();
        const result = calculateMovements('a', pos);
        assert.equal(result['a'], 3);
    });

    it('adjacent snails get +2', () => {
        const pos = initialPositions();
        const result = calculateMovements('a', pos);
        assert.equal(result['9'], 2); // d=1
        assert.equal(result['b'], 2); // d=1
        assert.equal(result['8'], 2); // d=2
        assert.equal(result['c'], 2); // d=2
    });

    it('far snails get -1', () => {
        const pos = initialPositions();
        pos['2'] = 5; // Give it some starting position
        const result = calculateMovements('a', pos);
        assert.equal(result['2'], 4); // d=8, -1 from 5
    });

    it('cant go below ring 0', () => {
        const pos = initialPositions();
        const result = calculateMovements('a', pos);
        // Snails at ring 0 with -1 movement stay at 0
        assert.equal(result['2'], 0); // d=8, would be -1 but clamped to 0
    });

    it('cant go above maxRing', () => {
        const pos = initialPositions();
        pos['a'] = 15;
        const result = calculateMovements('a', pos, 16);
        assert.equal(result['a'], 16); // 15 + 3 = 18, clamped to 16
    });
});

describe('checkWinner', () => {
    it('returns null when no winner', () => {
        const pos = initialPositions();
        pos['a'] = 10;
        assert.equal(checkWinner(pos, 16), null);
    });

    it('returns winner at max ring', () => {
        const pos = initialPositions();
        pos['f'] = 16;
        assert.equal(checkWinner(pos, 16), 'f');
    });
});

describe('determineFurthestSnail', () => {
    it('picks furthest snail', () => {
        const blocks = [
            { snail_positions: { '0': 1, '1': 3, '2': 2 }, block_sequence: 0 },
            { snail_positions: { '0': 4, '1': 5, '2': 7 }, block_sequence: 1 },
        ];
        assert.equal(determineFurthestSnail(blocks), '2');
    });

    it('breaks ties by earliest arrival', () => {
        const blocks = [
            { snail_positions: { '0': 5, '1': 3, '2': 2 }, block_sequence: 0 },
            { snail_positions: { '0': 5, '1': 5, '2': 4 }, block_sequence: 1 },
        ];
        // Both 0 and 1 at ring 5, but 0 got there first (block 0)
        assert.equal(determineFurthestSnail(blocks), '0');
    });
});
