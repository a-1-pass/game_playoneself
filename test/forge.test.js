import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    ORES,
    STATS,
    PART_KINDS,
    PART_KIND_IDS,
    EQUIP_TYPES,
    ORE_BONUS,
    oreBonusLines,
    oreBonusRange,
    oreStats,
    oreRollGrade,
    addOre,
    peekOreRoll,
    consumeOreRoll,
    rollOre,
    partSprite,
    partStats,
    previewEquipment,
    smeltOre,
    assembleEquipment,
    equipItem,
    unequipSlot,
    totalEquippedStats
} from '../src/forge.js';
import { BALANCE } from '../src/config.js';

function emptySave() {
    return { meta: { wallet: 0, ores: {}, forge: { parts: [], equipment: [], equipped: {} } } };
}

function fixedRng(value = 0.5) {
    return () => value;
}

test('forge: 30 ores each have tiered 6-dimension coefficients', () => {
    assert.equal(ORES.length, 30);
    const expectedLines = { white: 1, green: 2, blue: 3, purple: 4, gold: 5, red: 6 };
    const tierSum = {};
    for (const ore of ORES) {
        const bonus = ORE_BONUS[ore.id];
        assert.ok(bonus, `missing bonus for ${ore.id}`);
        const lines = oreBonusLines(ore.id);
        assert.equal(lines.length, expectedLines[ore.color], `${ore.id} line count`);
        assert.ok(lines.every((l) => l.coefficient > 0));
        assert.ok(lines.every((l) => STATS.some((s) => s.id === l.id)));
        tierSum[ore.color] =
            (tierSum[ore.color] || 0) + lines.reduce((sum, l) => sum + l.coefficient, 0);
    }
    const order = ['white', 'green', 'blue', 'purple', 'gold', 'red'];
    for (let i = 1; i < order.length; i++) {
        assert.ok(tierSum[order[i]] > tierSum[order[i - 1]], 'higher tiers grant more');
    }
});

test('forge: 15 part kinds x 10 styles have all sprites', () => {
    assert.equal(PART_KIND_IDS.length, 15);
    for (const [kind, def] of Object.entries(PART_KINDS)) {
        assert.equal(def.styles.length, 10, kind);
        for (let style = 1; style <= 10; style++) {
            const file = join(
                dirname(fileURLToPath(import.meta.url)),
                '..',
                partSprite(kind, style).slice(2)
            );
            assert.ok(existsSync(file), `missing sprite ${file}`);
        }
    }
    assert.equal(
        Object.values(EQUIP_TYPES).reduce((n, r) => n + r.parts.length, 0),
        15
    );
});

test('forge: partStats follows ore dimensions and tier quality', () => {
    const whitePart = partStats('white-1', 'blade', fixedRng());
    const redPart = partStats('red-1', 'blade', fixedRng());
    assert.deepEqual(Object.keys(whitePart), ['attack']);
    assert.equal(Object.keys(redPart).length, 6);
    assert.ok(redPart.attack > whitePart.attack);
    assert.ok(redPart.speed > 0 && redPart.regen > 0 && redPart.defense > 0);
});

test('forge: smelt consumes ore and creates a valid random part', () => {
    const save = emptySave();
    save.meta.ores['purple-3'] = 2;
    const res = smeltOre(save, 'purple-3', fixedRng(0.45));
    assert.equal(res.ok, true);
    assert.equal(save.meta.ores['purple-3'], 1);
    assert.equal(save.meta.forge.parts.length, 1);
    const part = res.part;
    assert.equal(part.oreId, 'purple-3');
    assert.ok(PART_KINDS[part.kind]);
    assert.ok(part.style >= 1 && part.style <= 10);
    assert.equal(Object.keys(part.stats).length, 4);
    assert.equal(smeltOre(save, 'red-1').ok, false);
    assert.equal(smeltOre(save, 'purple-3', fixedRng()).ok, true);
    assert.equal(save.meta.ores['purple-3'], 0);
});

test('forge: weapon assembly requires grip+blade+guard and grip decides handedness', () => {
    const save = emptySave();
    const mk = (id, kind, style, oreId) => ({
        id,
        kind,
        style,
        oreId,
        stats: partStats(oreId, kind, fixedRng())
    });
    save.meta.forge.parts = [
        mk('p1', 'grip', 7, 'red-1'),
        mk('p2', 'blade', 3, 'red-1'),
        mk('p3', 'guard', 9, 'red-1')
    ];
    const bad = assembleEquipment(save, { type: 'weapon', parts: { grip: 'p1', blade: 'p2' } });
    assert.equal(bad.ok, false);
    assert.equal(bad.reason, 'missing_part');
    const res = assembleEquipment(save, {
        type: 'weapon',
        parts: { grip: 'p1', blade: 'p2', guard: 'p3' }
    });
    assert.equal(res.ok, true);
    assert.equal(res.equipment.twoHanded, true);
    assert.equal(res.equipment.sameColor, true);
    assert.equal(Object.keys(res.equipment.stats).length, 6);
    assert.equal(save.meta.forge.parts.length, 0);
    assert.equal(save.meta.forge.equipment.length, 1);
});

test('forge: same-color resonance boosts stats by 10%', () => {
    const parts = [
        { kind: 'grip', style: 1, oreId: 'blue-1', stats: { attack: 10 } },
        { kind: 'blade', style: 1, oreId: 'blue-1', stats: { attack: 20 } },
        { kind: 'guard', style: 1, oreId: 'blue-2', stats: { attack: 10 } }
    ];
    const p = previewEquipment(parts);
    assert.equal(p.sameColor, true);
    assert.equal(p.stats.attack, 44);
    const mixed = previewEquipment([...parts.slice(0, 2), { ...parts[2], oreId: 'red-1' }]);
    assert.equal(mixed.sameColor, false);
    assert.equal(mixed.stats.attack, 40);
});

test('forge: equipping respects two-handed/shield exclusion and two ring slots', () => {
    const save = emptySave();
    const item = (id, type, twoHanded = false, stats = { attack: 5 }) => ({
        id,
        type,
        twoHanded,
        stats,
        parts: [],
        name: id,
        dominant: 'white'
    });
    save.meta.forge.equipment = [
        item('e1', 'weapon', false, { attack: 5 }),
        item('e2', 'weapon', true, { attack: 20 }),
        item('e3', 'shield', false, { defense: 8 }),
        item('e4', 'ring', false, { hp: 12 }),
        item('e5', 'ring', false, { exp: 6 })
    ];
    assert.equal(equipItem(save, 'e1').ok, true);
    assert.equal(equipItem(save, 'e3').ok, true);
    assert.equal(equipItem(save, 'e2').ok, true);
    assert.equal(save.meta.forge.equipped.shield, null, 'two-handed removes shield');
    assert.equal(equipItem(save, 'e3').ok, true);
    assert.equal(save.meta.forge.equipped.weapon, null, 'shield removes two-handed');
    assert.equal(equipItem(save, 'e1').ok, true);
    assert.equal(equipItem(save, 'e4').ok, true);
    assert.equal(equipItem(save, 'e5').ok, true);
    assert.equal(save.meta.forge.equipped.ring1, 'e4');
    assert.equal(save.meta.forge.equipped.ring2, 'e5');
    assert.deepEqual(totalEquippedStats(save), { attack: 5, defense: 8, hp: 12, exp: 6 });
    assert.equal(unequipSlot(save, 'ring1'), true);
    assert.equal(save.meta.forge.equipped.ring1, null);
});

test('forge: ore attributes roll within the configured purity band', () => {
    assert.equal(BALANCE.ORE_ROLL_MIN, 0.8);
    assert.equal(BALANCE.ORE_ROLL_MAX, 1.2);
    const low = rollOre('red-1', () => 0);
    const high = rollOre('red-1', () => 1);
    assert.equal(low.roll, 0.8);
    assert.equal(high.roll, 1.2);
    assert.equal(low.stats.attack, 7.7); // 12 * 0.8% = 7.68 -> 7.7
    assert.equal(high.stats.attack, 11.5); // 12 * 1.2% = 11.52 -> 11.5
    assert.ok(high.stats.attack > low.stats.attack);

    const range = oreBonusRange('white-1');
    assert.equal(range.length, 1);
    assert.equal(range[0].min, 1.3); // 2 * 0.8% = 1.28 -> 1.3
    assert.equal(range[0].max, 1.9); // 2 * 1.2% = 1.92 -> 1.9
    assert.deepEqual(oreStats('white-1', 1), { attack: 1.6 });
    assert.equal(oreBonusLines('white-1', 1.2)[0].value, 1.9);
    assert.equal(oreRollGrade(1.18).id, 'perfect');
    assert.equal(oreRollGrade(1.0).id, 'normal');
    assert.equal(oreRollGrade(0.85).id, 'poor');
});

test('forge: mined ore purity is stored and consumed by smelting', () => {
    const save = emptySave();
    const a = addOre(save, 'blue-1', () => 0); // roll 0.8
    assert.equal(a.ok, true);
    assert.equal(addOre(save, 'blue-1', () => 1).ok, true); // roll 1.2
    assert.equal(save.meta.ores['blue-1'], 2);
    assert.deepEqual(save.meta.oreRolls['blue-1'], [0.8, 1.2]);
    assert.equal(peekOreRoll(save, 'blue-1'), 1.2, 'last mined ore is smelted first');

    const res = smeltOre(save, 'blue-1', fixedRng(0.5));
    assert.equal(res.ok, true);
    assert.equal(res.part.roll, 1.2);
    assert.deepEqual(save.meta.oreRolls['blue-1'], [0.8]);
    assert.equal(peekOreRoll(save, 'blue-1'), 0.8);

    const lowStats = partStats('blue-1', 'blade', fixedRng(0.5), 0.8);
    const highStats = partStats('blue-1', 'blade', fixedRng(0.5), 1.2);
    assert.ok(highStats.attack > lowStats.attack);
    assert.equal(highStats.attack / lowStats.attack, 1.5);

    const res2 = smeltOre(save, 'blue-1', fixedRng(0.5));
    assert.equal(res2.part.roll, 0.8);
    assert.equal(save.meta.ores['blue-1'], 0);
    assert.equal(consumeOreRoll(save, 'blue-1'), 1, 'legacy ore falls back to 1.0');
});
