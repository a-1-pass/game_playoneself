import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ORES, ORE_COLORS, pickOre } from '../src/mining.js';
import { BALANCE } from '../src/config.js';

test('mining: 30 ores in 6 color groups, each with a unique sprite', () => {
    assert.equal(ORE_COLORS.length, 6);
    assert.deepEqual(
        ORE_COLORS.map((c) => c.id),
        ['white', 'green', 'blue', 'purple', 'gold', 'red']
    );
    assert.equal(ORES.length, 30);
    for (const color of ORE_COLORS) {
        assert.equal(ORES.filter((o) => o.color === color.id).length, 5);
    }
    assert.equal(new Set(ORES.map((o) => o.id)).size, 30);
    assert.equal(new Set(ORES.map((o) => o.icon)).size, 30);
    for (const ore of ORES) {
        assert.equal(ore.weight, null, `${ore.id} weight is a placeholder`);
        assert.equal(ore.ability, null, `${ore.id} ability is a placeholder`);
        const file = join(dirname(fileURLToPath(import.meta.url)), '..', ore.icon.slice(2));
        assert.ok(existsSync(file), `missing sprite ${ore.icon}`);
    }
    assert.ok(BALANCE.MINE_COST > 0);
    assert.ok(BALANCE.MINE_ANIM_MS > 0);
    assert.ok(BALANCE.ORE_ROLL_MIN > 0 && BALANCE.ORE_ROLL_MAX > BALANCE.ORE_ROLL_MIN);
});

test('mining: placeholder draw always returns a defined ore', () => {
    for (const r of [0, 0.17, 0.5, 0.83, 0.9999]) {
        assert.ok(ORES.includes(pickOre(() => r)));
    }
});
