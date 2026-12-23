import test from 'node:test';
import assert from 'node:assert/strict';
import { Enemy, EnemyHazard, Player, assignLateSkill } from '../src/entities.js';
import { BOSSES, ENEMIES } from '../src/data.js';
import { BALANCE, CONFIG } from '../src/config.js';
import { Game } from '../src/main.js';

function makeGame(gameTime = 300) {
    const player = new Player(1000, 800);
    const telegraphs = [];
    const game = {
        player,
        gameTime,
        enemies: [],
        enemyProjectiles: [],
        enemyHazards: [],
        telegraphs,
        enemyDmgMult: 1,
        run: {},
        input: { getMoveVector: () => ({ x: 0, y: 0 }) },
        combat: {
            telegraph(x, y, radius, color, fn, delay) {
                telegraphs.push({ x, y, radius, color, fn, delay });
            }
        },
        audio: { shoot() {}, bossWarn() {} },
        createParticles() {},
        createFloatingText() {},
        onPlayerHurt() {},
        shake() {},
        _announce() {}
    };
    game.spawnEnemyHazard = (x, y, opts) => {
        game.enemyHazards.push(new EnemyHazard(x, y, opts));
    };
    game._bossRangedAttack = Game.prototype._bossRangedAttack;
    game._bossGlobalAttack = Game.prototype._bossGlobalAttack;
    return game;
}

function closeTo(actual, expected, epsilon = 1e-6) {
    assert.ok(Math.abs(actual - expected) < epsilon, `${actual} != ${expected}`);
}

test('late game: initial XP base is centralized and increased', () => {
    const player = new Player(0, 0);
    assert.equal(BALANCE.EXP_BASE, 80);
    assert.equal(player.expToNext, BALANCE.EXP_BASE);
});

test('late game: mutations unlock by time instead of only scaling HP', () => {
    const early = new Enemy(0, 0, ENEMIES.BAT, 1, 1);
    assert.equal(
        assignLateSkill(early, 179, () => 0),
        null
    );

    const dasher = new Enemy(0, 0, ENEMIES.BAT, 1, 1);
    assert.equal(
        assignLateSkill(dasher, 180, () => 0),
        'dash'
    );

    const caster = new Enemy(0, 0, ENEMIES.BAT, 1, 1);
    const casterRolls = [0, 0.99, 0.5];
    assert.equal(
        assignLateSkill(caster, 420, () => casterRolls.shift()),
        'snare'
    );

    const blinker = new Enemy(0, 0, ENEMIES.BAT, 1, 1);
    const blinkRolls = [0, 0.99, 0.5];
    assert.equal(
        assignLateSkill(blinker, 600, () => blinkRolls.shift()),
        'blink'
    );

    const boss = new Enemy(0, 0, BOSSES.REAPER, 1, 1);
    assert.equal(
        assignLateSkill(boss, 900, () => 0),
        null
    );
});

test('late game: regular ranged enemies upgrade to 3/5-shot spreads', () => {
    for (const [gameTime, expected] of [
        [299, 1],
        [300, 3],
        [600, 5]
    ]) {
        const game = makeGame(gameTime);
        const mage = new Enemy(900, 800, ENEMIES.MAGE, 1, 1);
        mage.fireTimer = 0;
        mage.update(0.016, game);
        assert.equal(game.enemyProjectiles.length, expected);
    }
});

test('late game: volley mutation fires 3/5 projectiles', () => {
    for (const [gameTime, expected] of [
        [300, 3],
        [600, 5]
    ]) {
        const game = makeGame(gameTime);
        const enemy = new Enemy(700, 800, ENEMIES.BAT, 1, 1);
        enemy.lateSkill = 'volley';
        enemy.skillTimer = 0;
        enemy.update(0.016, game);
        assert.equal(game.enemyProjectiles.length, expected);
        assert.ok(game.enemyProjectiles.every((p) => p.damage > 0));
    }
});

test('late game: dash mutation moves in pixels per second, not per frame', () => {
    const game = makeGame(300);
    const enemy = new Enemy(700, 800, ENEMIES.BAT, 1, 1);
    enemy.lateSkill = 'dash';
    enemy.skillTimer = 0;
    enemy.update(0.016, game);
    assert.ok(enemy.skillActive > 0);
    const before = enemy.x;
    enemy.update(0.1, game);
    closeTo(enemy.x - before, 42);
});

test('late game: snare creates a real damaging and slowing ground zone', () => {
    const game = makeGame(420);
    const enemy = new Enemy(700, 800, ENEMIES.BAT, 1, 1);
    enemy.lateSkill = 'snare';
    enemy.skillTimer = 0;
    enemy.update(0.016, game);
    assert.equal(game.enemyHazards.length, 1);
    assert.equal(game.enemyHazards[0].delay, 0.8);

    const hazard = new EnemyHazard(game.player.x, game.player.y, {
        delay: 0,
        duration: 2,
        damage: 10,
        slowPct: 0.35
    });
    hazard.update(0.016, game);
    assert.equal(game.player.hp, 90);
    assert.ok(game.player.snareTimer > 0);

    game.input.getMoveVector = () => ({ x: 1, y: 0 });
    const before = game.player.x;
    game.player.update(0.1, game);
    closeTo(game.player.x - before, CONFIG.PLAYER_SPEED * 0.65 * 0.1);
});

test('late game: blink shows its destination before teleporting', () => {
    const game = makeGame(600);
    const enemy = new Enemy(600, 800, ENEMIES.BAT, 1, 1);
    enemy.lateSkill = 'blink';
    enemy.skillTimer = 0;
    enemy.update(0.016, game);
    assert.equal(game.telegraphs.length, 1);
    // 预警期间仍可正常追击，但尚未移动到预警落点。
    assert.ok(Math.hypot(enemy.x - game.player.x, enemy.y - game.player.y) > 180);
    assert.notEqual(enemy.x, game.telegraphs[0].x);
    game.telegraphs[0].fn();
    closeTo(Math.hypot(enemy.x - game.player.x, enemy.y - game.player.y), 140);
});

test('late game: every boss signature includes aimed ranged shots', () => {
    const game = makeGame(600);
    const boss = new Enemy(800, 800, BOSSES.VOID_LORD, 1, 1);
    Game.prototype.onBossAbility.call(game, boss);
    assert.equal(game.enemyProjectiles.length, 3);
    assert.ok(game.enemyProjectiles.every((p) => p.damage > 0));
    assert.ok(boss.x > 800); // The original charge still happens.
});

test('late game: full-map boss attack has visible safe zones and real punishment', () => {
    const game = makeGame(600);
    const boss = new Enemy(800, 800, BOSSES.DOOM_BRINGER, 1, 1);
    boss.castCount = 3;
    Game.prototype._bossGlobalAttack.call(game, boss);

    const red = game.telegraphs.find((o) => o.color === '#ff2244');
    const safeZones = game.telegraphs.filter((o) => o.color === '#33ff99');
    assert.ok(red.radius >= CONFIG.ARENA_WIDTH);
    assert.equal(safeZones.length, 3);
    assert.equal(red.delay, 1.45);

    game.player.x = safeZones[0].x;
    game.player.y = safeZones[0].y;
    red.fn();
    assert.equal(game.player.hp, 100);

    game.player.x = 0;
    game.player.y = 0;
    game.player.invincible = false;
    red.fn();
    assert.ok(game.player.hp < 100);
});
