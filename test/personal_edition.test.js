import test from 'node:test';
import assert from 'node:assert/strict';
import { BALANCE, formatNumber } from '../src/config.js';
import {
    AFFIXES,
    AffixSystem,
    QUALITY_ORDER,
    aggregateAffixes,
    qualityIndex,
    rollAffix
} from '../src/affix.js';
import { createDailyQuests, localDateKey, metaUpgradeCost } from '../src/meta.js';
import { runRating } from '../src/combat.js';

test('personal: formatNumber compacts K/M/B/T and handles signs and invalid values', () => {
    assert.equal(formatNumber(999), '999');
    assert.equal(formatNumber(1000), '1K');
    assert.equal(formatNumber(1500), '1.5K');
    assert.equal(formatNumber(1250000), '1.25M');
    assert.equal(formatNumber(2000000000), '2B');
    assert.equal(formatNumber(3000000000000), '3T');
    assert.equal(formatNumber(-1500), '-1.5K');
    assert.equal(formatNumber(Infinity), '0');
    assert.equal(formatNumber('not a number'), '0');
});

test('personal: affix catalogue has 42 unique entries across all three categories', () => {
    assert.equal(AFFIXES.length, 42);
    assert.equal(new Set(AFFIXES.map((a) => a.id)).size, 42);
    assert.deepEqual(new Set(AFFIXES.map((a) => a.category)), new Set(['attack', 'defense', 'utility']));
    for (const [category, count] of [['attack', 16], ['defense', 13], ['utility', 13]]) {
        assert.equal(AFFIXES.filter((a) => a.category === category).length, count);
    }
    for (const affix of AFFIXES) {
        assert.ok(affix.min > 0);
        assert.ok(affix.max >= affix.min);
    }
});

test('personal: quality rolls increase values and percentages aggregate as fractions', () => {
    const common = rollAffix('common', () => 0);
    const legendary = rollAffix('legendary', () => 0);
    assert.equal(common.id, 'damage');
    assert.equal(common.value, 5);
    assert.ok(legendary.value > common.value);
    assert.equal(qualityIndex('mythic'), QUALITY_ORDER.length - 1);
    const stats = aggregateAffixes({
        weapons: [{ affixes: [{ id: 'damage', value: 10 }, { id: 'damage', value: 5 }, { id: 'pierce', value: 2 }] }]
    });
    assert.ok(Math.abs(stats.damagePct - 0.15) < 1e-12);
    assert.equal(stats.pierce, 2);
});

test('personal: three affixes promote to one of the next quality', () => {
    const game = {
        save: { meta: { discoveredAffixes: {} } },
        player: { weapons: [], recalculateStats() {} }
    };
    const system = new AffixSystem(game);
    const weapon = {
        affixes: [
            { id: 'damage', quality: 'common', value: 5 },
            { id: 'armor', quality: 'common', value: 1 },
            { id: 'regen', quality: 'common', value: 0.2 }
        ]
    };
    system.promote(weapon, 'common');
    assert.equal(weapon.affixes.length, 1);
    assert.equal(weapon.affixes[0].quality, 'rare');
});

test('personal: identical affixes stack instead of consuming another slot', () => {
    const weapon = { affixes: [{ id: 'damage', quality: 'common', value: 5 }] };
    const game = {
        save: { meta: { discoveredAffixes: {} } },
        player: { weapons: [weapon], recalculateStats() {} }
    };
    const system = new AffixSystem(game);
    system.grant(weapon, 'common', 'damage');
    assert.equal(weapon.affixes.length, 1);
    assert.ok(weapon.affixes[0].value > 5);
});

test('personal: permanent-upgrade prices grow exponentially and daily quests reset by date', () => {
    assert.equal(metaUpgradeCost(0), BALANCE.META_BASE_COST);
    assert.equal(metaUpgradeCost(1), Math.floor(BALANCE.META_BASE_COST * BALANCE.META_COST_GROWTH));
    assert.ok(metaUpgradeCost(BALANCE.META_MAX_LEVEL - 1) > metaUpgradeCost(0));
    const date = localDateKey(new Date(2026, 11, 23));
    const quests = createDailyQuests(date);
    assert.equal(date, '2026-12-23');
    assert.equal(quests.length, 3);
    assert.deepEqual(quests.map((q) => q.id), ['kills', 'survive', 'coins']);
    assert.ok(quests.every((q) => q.date === date && q.progress === 0 && !q.claimed));
});

test('personal: run rating follows the configured thresholds', () => {
    const game = { kills: 0, gameTime: 0, run: { maxCombo: 0 }, player: { level: 1 } };
    assert.equal(runRating(game), 'C');
    for (let i = 0; i < BALANCE.RATING_THRESHOLDS.length; i++) {
        game.kills = BALANCE.RATING_THRESHOLDS[i];
        game.gameTime = 0;
        game.player.level = 0;
        game.run.maxCombo = 0;
        assert.equal(runRating(game), ['B', 'A', 'S', 'SSS'][i]);
    }
});
