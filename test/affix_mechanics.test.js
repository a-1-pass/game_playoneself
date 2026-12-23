import test from 'node:test';
import assert from 'node:assert/strict';
import { AFFIXES, AffixSystem, aggregateAffixes } from '../src/affix.js';
import { BALANCE, CONFIG } from '../src/config.js';
import { CombatDirector } from '../src/combat.js';
import { ENEMIES } from '../src/data.js';
import {
    Enemy,
    EnemyProjectile,
    ExpOrb,
    Player,
    Projectile
} from '../src/entities.js';
import { setLocale, t } from '../src/i18n.js';

function movementGame() {
    return { input: { getMoveVector: () => ({ x: 0, y: 0 }) }, run: { longestUnhit: 0 } };
}

function enemyGame(stats = {}, combo = 0) {
    const player = new Player(0, 0);
    player.affixStats = { ...stats };
    return {
        player,
        enemies: [],
        combat: { combo, onDamage() {} },
        createFloatingText() {},
        createParticles() {}
    };
}

function makeEnemy(game, x = 100) {
    const enemy = new Enemy(x, 0, ENEMIES.BAT, 1, 1);
    enemy.maxHp = 1000;
    enemy.hp = 1000;
    return enemy;
}

test('affix expansion: every catalogue stat aggregates with the correct unit', () => {
    const stats = aggregateAffixes({
        weapons: [{ affixes: AFFIXES.map((a) => ({ id: a.id, value: a.max })) }]
    });
    for (const def of AFFIXES) {
        const expected = def.max / (def.unit === '%' ? 100 : 1);
        assert.ok(Math.abs(stats[def.stat] - expected) < 1e-12, def.id);
    }
});

test('affix expansion: every entry has non-fallback English and Chinese text', () => {
    for (const locale of ['en', 'zh']) {
        setLocale(locale);
        for (const def of AFFIXES) {
            assert.notEqual(t(`affix_${def.id}`), `affix_${def.id}`);
            assert.notEqual(t(`affixDesc_${def.id}`), `affixDesc_${def.id}`);
        }
    }
    setLocale('en');
});

test('affix expansion: forced grants roll values from the forced definition', () => {
    const weapon = { affixes: [] };
    const game = {
        save: { meta: { discoveredAffixes: {} } },
        player: { weapons: [weapon], recalculateStats() {} }
    };
    const system = new AffixSystem(game);
    const rolled = system.grant(weapon, 'common', 'barrier');
    assert.equal(rolled.id, 'barrier');
    assert.ok(rolled.value >= 5 && rolled.value <= 12);
});

test('affix expansion: quality luck changes the actual quality roll', () => {
    const game = { player: { affixStats: { qualityLuckPct: 0.05 } } };
    const system = new AffixSystem(game);
    const original = Math.random;
    Math.random = () => 0.5;
    try {
        assert.equal(system.rollQuality(1), 'rare');
        game.player.affixStats.qualityLuckPct = 0;
        assert.equal(system.rollQuality(1), 'common');
    } finally {
        Math.random = original;
    }
});

test('affix expansion: ignite ticks through the real enemy update and keeps strongest burn', () => {
    const game = enemyGame({ burnPct: 0.2 });
    const enemy = makeEnemy(game);
    enemy.takeDamage(100, game);
    assert.equal(enemy.hp, 900);
    assert.ok(Math.abs(enemy.burnDps - (100 * 0.2) / BALANCE.BURN_DURATION) < 1e-12);
    enemy.update(BALANCE.BURN_TICK, game);
    assert.ok(enemy.hp < 900 && enemy.hp > 896);
    game.player.affixStats.burnPct = 0.4;
    enemy.takeDamage(100, game);
    assert.ok(Math.abs(enemy.burnDps - (100 * 0.4) / BALANCE.BURN_DURATION) < 1e-12);
    assert.equal(enemy.burnTimer, BALANCE.BURN_DURATION);
    assert.equal(enemy.burnStacks, undefined);
});

test('affix expansion: frost and knockback alter live enemy state and position', () => {
    const game = enemyGame({ slowPct: 0.2, knockback: 8 });
    const enemy = makeEnemy(game, 100);
    enemy.takeDamage(100, game);
    assert.equal(enemy.slowPct, 0.2);
    assert.equal(enemy.slowTimer, BALANCE.SLOW_DURATION);
    assert.equal(enemy.x, 108);
});

test('affix expansion: execute respects health threshold and boss immunity', () => {
    const game = enemyGame({ executePct: 0.05 });
    const enemy = makeEnemy(game, 500);
    enemy.hp = 50;
    enemy.takeDamage(1, game);
    assert.equal(enemy.hp, 0);
    const boss = makeEnemy(game, 500);
    boss.boss = true;
    boss.hp = 50;
    boss.takeDamage(1, game);
    assert.equal(boss.hp, 49);
});

test('affix expansion: elite, close-range and combo damage affect dealt damage', () => {
    const eliteGame = enemyGame({ eliteDamagePct: 0.25 });
    const elite = makeEnemy(eliteGame, 500);
    elite.elite = true;
    elite.takeDamage(100, eliteGame);
    assert.equal(elite.hp, 875);

    const closeGame = enemyGame({ closeDamagePct: 0.25 });
    const close = makeEnemy(closeGame, 100);
    close.takeDamage(100, closeGame);
    assert.equal(close.hp, 875);

    const comboGame = enemyGame({ comboDamagePct: 0.002 }, 50);
    const combo = makeEnemy(comboGame, 500);
    combo.takeDamage(100, comboGame);
    assert.equal(combo.hp, 890);
});

test('affix expansion: projectile speed is applied to the projectile entity', () => {
    const player = { affixStats: { projectileSpeedPct: 0.5 }, getAreaMult: () => 1 };
    const def = { id: 'knife', speed: 300, baseRange: 300 };
    const projectile = new Projectile(0, 0, 0, def, 10, 1, player);
    assert.equal(projectile.speed, 450);
    assert.equal(projectile.vx, 450);
});

test('affix expansion: barrier absorbs damage and recharges only after the safe delay', () => {
    const p = new Player(0, 0);
    p.affixStats = { shield: 20 };
    p.recalculateStats();
    assert.equal(p.shield, 20);
    p.takeDamage(30, { run: {} });
    assert.equal(p.shield, 0);
    assert.equal(p.hp, 90);
    const game = movementGame();
    p.update(BALANCE.SHIELD_RECHARGE_DELAY - 0.1, game);
    assert.equal(p.shield, 0);
    p.update(0.2, game);
    p.update(0.01, game);
    assert.ok(p.shield > 0);
});

test('affix expansion: revival consumes a charge and grants configured recovery', () => {
    const p = new Player(0, 0);
    p.affixStats = { revive: 1 };
    p.recalculateStats();
    p.hp = 10;
    p.takeDamage(999, { run: {} });
    assert.equal(p.dead, false);
    assert.equal(p.revivesLeft, 0);
    assert.equal(p.hp, p.maxHp * BALANCE.REVIVE_HP_PCT);
    assert.equal(p.invincibleTimer, BALANCE.REVIVE_INVINCIBILITY);
    p.invincible = false;
    p.takeDamage(999, { run: {} });
    assert.equal(p.dead, true);
});

test('affix expansion: healing, hit invincibility and contextual reductions are real', () => {
    const healing = new Player(0, 0);
    healing.hp = 50;
    healing.affixStats = { healingPct: 0.5 };
    healing.heal(10);
    assert.equal(healing.hp, 65);

    const iframes = new Player(0, 0);
    iframes.affixStats = { invincibilityPct: 1 };
    iframes.takeDamage(10, { run: {} });
    assert.equal(iframes.invincibleTimer, CONFIG.INVINCIBILITY_TIME * 2);

    const ward = new Player(0, 0);
    ward.affixStats = { projectileReductionPct: 0.25 };
    ward.takeDamage(40, { run: {} }, { projectile: true });
    assert.equal(ward.hp, 70);

    const lastStand = new Player(0, 0);
    lastStand.hp = 30;
    lastStand.affixStats = { lowHpReductionPct: 0.2 };
    lastStand.takeDamage(20, { run: {} });
    assert.equal(lastStand.hp, 14);
});

test('affix expansion: enemy projectiles identify their damage source', () => {
    let receivedOptions = null;
    const player = {
        x: 0,
        y: 0,
        size: 20,
        invincible: false,
        takeDamage(_damage, _game, opts) { receivedOptions = opts; }
    };
    const projectile = new EnemyProjectile(0, 0, 0, 10, 20);
    projectile.update(0.01, { player, createFloatingText() {} });
    assert.equal(receivedOptions.projectile, true);
});

test('affix expansion: XP orb lifetime and pickup healing use affix values', () => {
    const p = new Player(0, 0);
    p.hp = 50;
    p.affixStats = { expHealPct: 0.02 };
    const orb = new ExpOrb(0, 0, 1, CONFIG.EXP_ORB_LIFETIME * 1.5);
    assert.equal(orb.life, 45);
    orb.update(0.01, {
        player: p,
        run: {},
        createFloatingText() {},
        audio: { pickup() {} }
    });
    assert.equal(p.hp, 52);
    assert.equal(orb.shouldRemove, true);
});

test('affix expansion: elite kills heal and extend the real combo timer', () => {
    const player = new Player(0, 0);
    player.hp = 50;
    player.affixStats = { eliteHealPct: 0.1, comboWindowPct: 0.5 };
    const game = {
        player,
        run: {},
        meta: { onKill() {} },
        spatial: { queryRect: () => [] }
    };
    const director = {
        game,
        combo: 0,
        comboTimer: 0,
        chests: new Array(12).fill({}),
        getComboWindow: CombatDirector.prototype.getComboWindow
    };
    CombatDirector.prototype.onKill.call(director, { elite: true });
    assert.equal(player.hp, 60);
    assert.equal(director.comboTimer, BALANCE.COMBO_WINDOW * 1.5);
});

test('affix expansion: chest coin reward is multiplied before banking', () => {
    let banked = 0;
    const game = {
        player: { weapons: [], affixStats: { chestGoldPct: 0.25 } },
        meta: { addCoins(amount) { banked = amount; } }
    };
    const original = Math.random;
    Math.random = () => 0.9;
    try {
        CombatDirector.prototype.grantChestReward.call({ game });
    } finally {
        Math.random = original;
    }
    assert.equal(banked, 588);
});
