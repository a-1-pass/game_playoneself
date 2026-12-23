import test from 'node:test';
import assert from 'node:assert/strict';
import { Enemy, EnemyHazard, Player, assignLateSkill } from '../src/entities.js';
import { BOSSES, ENEMIES } from '../src/data.js';
import { BALANCE, CONFIG } from '../src/config.js';
import { Game } from '../src/main.js';

function makeGame(waveNumber = 4) {
    const player = new Player(1000, 800);
    const telegraphs = [];
    const game = {
        player,
        gameTime: (waveNumber - 1) * CONFIG.WAVE_DURATION,
        waveNumber,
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

test('late game: dash unlocks at player level 5 and later skills use weights', () => {
    const early = new Enemy(0, 0, ENEMIES.BAT, 1, 1);
    assert.equal(
        assignLateSkill(early, 4, () => 0),
        null
    );

    const dasher = new Enemy(0, 0, ENEMIES.BAT, 1, 1);
    assert.equal(
        assignLateSkill(dasher, 5, () => 0),
        'dash'
    );

    const noMutation = new Enemy(0, 0, ENEMIES.BAT, 1, 1);
    assert.equal(
        assignLateSkill(noMutation, 5, () => 0.18),
        null
    );

    const caster = new Enemy(0, 0, ENEMIES.BAT, 1, 1);
    const casterRolls = [0, 160 / 175, 0.5];
    assert.equal(
        assignLateSkill(caster, 11, () => casterRolls.shift()),
        'snare'
    );

    const blinker = new Enemy(0, 0, ENEMIES.BAT, 1, 1);
    const blinkRolls = [0, 185 / 195, 0.5];
    assert.equal(
        assignLateSkill(blinker, 14, () => blinkRolls.shift()),
        'blink'
    );

    const boss = new Enemy(0, 0, BOSSES.REAPER, 1, 1);
    assert.equal(
        assignLateSkill(boss, 20, () => 0),
        null
    );
});

test('late game: level 8 dash/volley appearance follows 100:45 weights', () => {
    const counts = { dash: 0, volley: 0 };
    for (let i = 0; i < 1450; i++) {
        const enemy = new Enemy(0, 0, ENEMIES.BAT, 1, 1);
        const rolls = [0, (i + 0.5) / 1450, 0.5];
        const skill = assignLateSkill(enemy, 8, () => rolls.shift());
        counts[skill]++;
    }
    assert.deepEqual(counts, { dash: 1000, volley: 450 });
});

test('late game: regular ranged enemies upgrade to 3/5-shot spreads by wave', () => {
    for (const [waveNumber, expected] of [
        [3, 1],
        [4, 3],
        [8, 5]
    ]) {
        const game = makeGame(waveNumber);
        const mage = new Enemy(900, 800, ENEMIES.MAGE, 1, 1);
        mage.fireTimer = 0;
        mage.update(0.016, game);
        assert.equal(game.enemyProjectiles.length, expected);
    }
});

test('late game: volley mutation fires 3/5 projectiles by wave', () => {
    for (const [waveNumber, expected] of [
        [4, 3],
        [8, 5]
    ]) {
        const game = makeGame(waveNumber);
        const enemy = new Enemy(700, 800, ENEMIES.BAT, 1, 1);
        enemy.lateSkill = 'volley';
        enemy.skillTimer = 0;
        enemy.update(0.016, game);
        assert.equal(game.enemyProjectiles.length, expected);
        assert.ok(game.enemyProjectiles.every((p) => p.damage > 0));
    }
});

test('late game: dash mutation moves in pixels per second, not per frame', () => {
    const game = makeGame(4);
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
    const game = makeGame(6);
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
    const game = makeGame(8);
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
    const game = makeGame(8);
    const boss = new Enemy(800, 800, BOSSES.VOID_LORD, 1, 1);
    Game.prototype.onBossAbility.call(game, boss);
    assert.equal(game.enemyProjectiles.length, 3);
    assert.ok(game.enemyProjectiles.every((p) => p.damage > 0));
    assert.ok(boss.x > 800); // The original charge still happens.
});

test('late game: full-map boss attack has visible safe zones and real punishment', () => {
    const game = makeGame(8);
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
