#!/usr/bin/env node
/* Personal-edition end-to-end checks. Dev-only Playwright; no runtime deps. */
'use strict';
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const net = require('net');
const assert = require('assert/strict');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(ROOT, 'docs', 'screenshots');

function freePort() {
    return new Promise((resolve, reject) => {
        const s = net.createServer();
        s.on('error', reject);
        s.listen(0, () => {
            const port = s.address().port;
            s.close(() => resolve(port));
        });
    });
}
async function waitServer(url) {
    for (let i = 0; i < 60; i++) {
        try {
            const r = await fetch(url);
            if (r.ok) return;
        } catch {
            /* retry */
        }
        await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error('server timeout');
}
async function shot(page, name) {
    await page.screenshot({ path: path.join(SHOTS, name) });
}
async function main() {
    fs.mkdirSync(SHOTS, { recursive: true });
    const port = await freePort();
    const server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
        cwd: ROOT,
        env: { ...process.env, PORT: String(port) },
        stdio: 'ignore'
    });
    const browser = await chromium.launch({ headless: true });
    const errors = [];
    try {
        const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
        page.on('pageerror', (e) => errors.push(e.message));
        page.on('console', (m) => {
            if (m.type() === 'error') errors.push(m.text());
        });
        const url = `http://127.0.0.1:${port}/`;
        await page.goto(url);
        await page.evaluate(() =>
            localStorage.setItem(
                'vs_clone_save_v2',
                JSON.stringify({
                    flags: { howToSeen: true, tutorialDone: true, pwaPromptSeen: true },
                    settings: { locale: 'en' }
                })
            )
        );
        await page.reload();
        await page.waitForTimeout(300);
        assert.equal(await page.locator('#btnMeta').innerText(), '永久强化');

        await page.click('#btnDailyRewards');
        assert.equal(await page.locator('.checkin-day').count(), 7);
        assert.equal(await page.locator('.daily-quest').count(), 3);
        await page.click('[data-checkin]');
        assert.equal(await page.evaluate(() => window.__vsGame.save.meta.wallet), 100);
        await shot(page, 'personal-daily.png');
        await page.click('#metaScreen [data-close]');

        await page.click('#btnMeta');
        await page.click('[data-meta="attack"]');
        assert.equal(await page.evaluate(() => window.__vsGame.save.meta.upgrades.attack), 1);
        await page.click('#metaScreen [data-close]');
        await page.click('#btnAffixes');
        assert.equal(await page.locator('.affix-card').count(), 42);
        await page.evaluate(async () => {
            const g = window.__vsGame;
            const { AFFIXES } = await import('./src/affix.js');
            for (const def of AFFIXES) g.save.meta.discoveredAffixes[def.id] = 'legendary';
            g.affixes.showCollection();
        });
        assert.equal(await page.locator('.affix-card p').count(), 42);
        await shot(page, 'personal-affixes.png');
        await page.click('#affixCollectionScreen [data-close]');

        for (let i = 0; i < 5; i++) await page.click('#startTitle');
        await page.waitForTimeout(100);
        assert.equal(await page.locator('#cheatPanel').isVisible(), true);
        await page.click('[data-cheat="close"]');
        await page.click('#btnStart');
        await page.waitForTimeout(300);
        const draftRarity = await page.evaluate(() => {
            const g = window.__vsGame;
            const options = document.getElementById('upgradeOptions');
            const countHighQuality = () => {
                g.ui.showLevelUp(g.player, () => {}, g);
                return options.querySelectorAll(
                    '.quality-epic, .quality-legendary, .quality-mythic'
                ).length;
            };
            let openingHigh = 0;
            for (let i = 0; i < 40; i++) openingHigh += countHighQuality();
            g._openingDraft = false;
            let normalLevelOneHigh = 0;
            for (let i = 0; i < 20; i++) normalLevelOneHigh += countHighQuality();
            g._openingDraft = true;
            g.ui.showLevelUp(g.player, () => {}, g);
            return { openingHigh, normalLevelOneHigh };
        });
        assert.ok(draftRarity.openingHigh > 0, JSON.stringify(draftRarity));
        assert.equal(draftRarity.normalLevelOneHigh, 0, JSON.stringify(draftRarity));
        const newAffixEffects = await page.evaluate(async () => {
            const g = window.__vsGame;
            const p = g.player;
            const w = p.weapons[0];
            const { BALANCE, CONFIG } = await import('./src/config.js');
            const { Enemy, ExpOrb, Projectile } = await import('./src/entities.js');
            const { BOSSES, ENEMIES, WEAPONS } = await import('./src/data.js');
            g.state = 'paused';
            p.expToNext = 1000000000;
            const equip = (id) => {
                w.affixes = [];
                g.affixes.grant(w, 'common', id);
                g.affixes.recalculate(p);
            };

            equip('ignite');
            const burning = new Enemy(p.x + 100, p.y, ENEMIES.BAT, 1, 1);
            burning.maxHp = 1000;
            burning.hp = 1000;
            burning.takeDamage(100, g);
            const hpAfterHit = burning.hp;
            burning.update(BALANCE.BURN_TICK, g);
            const burn = burning.hp < hpAfterHit && burning.burnTimer > 0;

            equip('barrier');
            const hpBeforeBarrier = p.hp;
            const barrierValue = p.shield;
            p.invincible = false;
            p.takeDamage(100, g);
            const barrier =
                p.shield === 0 && Math.abs(p.hp - (hpBeforeBarrier - (100 - barrierValue))) < 1e-9;

            p.hp = p.maxHp;
            p.dead = false;
            equip('revival');
            p.hp = 1;
            p.invincible = false;
            p.takeDamage(9999, g);
            const revival = !p.dead && p.revivesLeft === 0 && p.hp > 0;

            p.dead = false;
            p.hp = 50;
            equip('expHeal');
            const healingOrb = new ExpOrb(p.x, p.y, 1);
            healingOrb.update(0.01, g);
            const expHeal = p.hp > 50;

            equip('orbLifetime');
            g.expOrbs = [];
            g.dropExp(p.x, p.y, 1);
            const orbLifetime = g.expOrbs[0].life > CONFIG.EXP_ORB_LIFETIME;

            equip('projectileSpeed');
            const projectile = new Projectile(p.x, p.y, 0, WEAPONS.KNIFE, 10, 1, p);
            const projectileSpeed = projectile.speed > WEAPONS.KNIFE.speed;

            equip('eliteHunter');
            g.enemies = [];
            const originalRandom = Math.random;
            Math.random = () => 0.1;
            try {
                g._spawnOne(g.currentWave.pool, 1, 1);
            } finally {
                Math.random = originalRandom;
            }
            const eliteSpawn = g.enemies.length === 1 && g.enemies[0].elite === true;

            const originalCombat = g.combat;
            const originalEnemyProjectiles = g.enemyProjectiles;
            g.enemyProjectiles = [];
            g.combat = { telegraph: (_x, _y, _radius, _color, fn) => fn() };
            g.onBossAbility({
                x: p.x + 200,
                y: p.y,
                ability: 'barrage',
                bossPhase: 0,
                type: BOSSES.BLOOD_TYRANT,
                damage: BOSSES.BLOOD_TYRANT.damage
            });
            // 现在所有 Boss 都附带远程扇形弹，因此弹数 = 远程弹 + 签名环形弹幕。
            const barrage = g.enemyProjectiles.length >= BOSSES.BLOOD_TYRANT.barrageCount + 3;
            g.enemyProjectiles = originalEnemyProjectiles;
            g.combat = originalCombat;

            w.affixes = [];
            g.affixes.recalculate(p);
            p.hp = p.maxHp;
            p.dead = false;
            p.invincible = false;
            g.enemies = [];
            g.expOrbs = [];
            g.state = 'playing';
            return {
                burn,
                barrier,
                revival,
                expHeal,
                orbLifetime,
                projectileSpeed,
                eliteSpawn,
                barrage
            };
        });
        assert.ok(Object.values(newAffixEffects).every(Boolean), JSON.stringify(newAffixEffects));
        await page.click('#cheatIcon');
        await page.click('[data-cheat="god"]');
        const god = await page.evaluate(async () => {
            const g = window.__vsGame;
            const { UNLOCKS } = await import('./src/data.js');
            const maxed = g.player.weapons.find((w) => w.level === 5);
            const unlocked = new Set(g.achievements.unlockedStartingWeapons());
            const unlockable = Object.values(UNLOCKS)
                .map((entry) => entry.weapon)
                .filter(Boolean);
            return {
                maxed: !!maxed,
                eligible: !!maxed && (!unlockable.includes(maxed.id) || unlocked.has(maxed.id)),
                affixes: g.player.weapons.reduce((n, w) => n + w.affixes.length, 0)
            };
        });
        assert.equal(god.maxed, true);
        assert.equal(god.eligible, true);
        assert.ok(god.affixes >= 1);
        await page.click('[data-cheat="levels"]');
        assert.ok(await page.evaluate(() => window.__vsGame.player.level >= 11));
        await page.click('[data-cheat="gold"]');
        assert.ok(await page.evaluate(() => window.__vsGame.runCoins >= 99999));
        const baseCooldown = await page.evaluate(() =>
            window.__vsGame.player.weapons
                .find((w) => w.def.type !== 'orbit')
                .getCooldown(window.__vsGame.player, window.__vsGame)
        );
        await page.evaluate(() => {
            const p = window.__vsGame.player;
            p.exp = 0;
            p.expToNext = 1000000;
            window._personalLevelBefore = p.level;
            window._personalStateBefore = window.__vsGame.state;
            window.__vsGame.state = 'levelup';
        });
        await page.click('[data-cheat="experience"]');
        const expFilled = await page.evaluate(() => {
            const g = window.__vsGame;
            const gained = g.player.level > window._personalLevelBefore;
            g._pendingLevelUps = 0;
            g.state = window._personalStateBefore;
            delete window._personalStateBefore;
            delete window._personalLevelBefore;
            return gained;
        });
        assert.equal(expFilled, true);
        for (const key of ['invincible', 'attackSpeed', 'noCooldown', 'moveSpeed'])
            await page.click(`[data-cheat="${key}"]`);
        const hp = await page.evaluate(() => {
            const g = window.__vsGame;
            const before = g.player.hp;
            g.player.takeDamage(9999, g);
            return before === g.player.hp;
        });
        assert.equal(hp, true);
        const cheatEffects = await page.evaluate(() => {
            const g = window.__vsGame;
            const p = g.player;
            const weapon = p.weapons.find((w) => w.def.type !== 'orbit');
            const noCooldown = weapon.getCooldown(p, g);
            const input = g.input;
            const originalMove = input.getMoveVector;
            const weapons = p.weapons;
            input.getMoveVector = () => ({ x: 1, y: 0 });
            p.weapons = [];
            p.x = 600;
            p.update(0.01, g);
            const distance = p.x - 600;
            p.weapons = weapons;
            input.getMoveVector = originalMove;
            const expected =
                240 * p.getSpeedMult() * (g.stageMods?.playerSpeedMult ?? 1) * 2 * 0.01;
            return { noCooldown, moveRatio: distance / expected };
        });
        assert.ok(Math.abs(cheatEffects.noCooldown - 1 / 60) < 1e-9);
        assert.ok(Math.abs(cheatEffects.moveRatio - 1) < 1e-9);
        await page.click('[data-cheat="waves"]');
        assert.equal(await page.evaluate(() => window.__vsGame.waveBonus), 5);
        await page.click('[data-cheat="boss"]');
        assert.equal(await page.evaluate(() => window.__vsGame.enemies.some((e) => e.boss)), true);
        await shot(page, 'personal-cheats.png');
        await page.click('[data-cheat="noCooldown"]');
        const fastCooldown = await page.evaluate(() => {
            const g = window.__vsGame;
            return g.player.weapons.find((w) => w.def.type !== 'orbit').getCooldown(g.player, g);
        });
        assert.ok(Math.abs(fastCooldown - baseCooldown * 0.1) < 1e-9);
        await page.click('[data-cheat="attackSpeed"]');
        await page.click('[data-cheat="close"]');
        const iconBefore = await page.locator('#cheatIcon').boundingBox();
        await page.mouse.move(
            iconBefore.x + iconBefore.width / 2,
            iconBefore.y + iconBefore.height / 2
        );
        await page.mouse.down();
        await page.mouse.move(iconBefore.x - 60, iconBefore.y + 80, { steps: 6 });
        await page.mouse.up();
        const iconAfter = await page.locator('#cheatIcon').boundingBox();
        assert.ok(iconBefore.x - iconAfter.x > 50);
        assert.equal(
            await page.evaluate(() => Number.isFinite(window.__vsGame.save.cheats.iconX)),
            true
        );

        await page.evaluate(() => {
            window.__vsGame.upgradePity = 2;
            window.__SURV_DEBUG__.grantLevel(1);
        });
        await page.waitForTimeout(250);
        const upgradeDebug = await page.evaluate(() => ({
            state: window.__vsGame.state,
            pending: window.__vsGame._pendingLevelUps,
            level: window.__vsGame.player.level,
            display: document.getElementById('levelUpMenu').style.display
        }));
        assert.equal(
            await page.locator('#upgradeOptions .upgrade-option').count(),
            3,
            JSON.stringify({ upgradeDebug, errors })
        );
        assert.ok(
            (await page
                .locator(
                    '#upgradeOptions .quality-epic, #upgradeOptions .quality-legendary, #upgradeOptions .quality-mythic'
                )
                .count()) >= 1
        );
        await page.click('#btnRerollUpgrades');
        assert.equal(await page.locator('#btnRerollUpgrades').isDisabled(), true);
        await page.locator('#upgradeOptions .upgrade-option').first().click();
        await page.waitForTimeout(250);
        assert.equal(await page.evaluate(() => window.__vsGame.state), 'playing');
        await page.evaluate(() => window.__vsGame.combat.openChest());
        await page.click('#openChestBtn');
        await page.waitForTimeout(1150);
        assert.equal(await page.locator('#closeChestBtn').isVisible(), true);
        await shot(page, 'personal-chest.png');
        await page.click('#closeChestBtn');
        assert.equal(await page.evaluate(() => window.__vsGame.state), 'playing');

        const transformed = await page.evaluate(() => {
            const g = window.__vsGame;
            g._spawnBoss(g.stageBosses[0], 1, 1);
            g.combat.activeBoss.hp = g.combat.activeBoss.maxHp * 0.6;
            g.combat.updateBoss();
            return g.combat.activeBoss.bossPhase >= 1;
        });
        assert.equal(transformed, true);
        const killCheats = await page.evaluate(() => {
            const g = window.__vsGame;
            const boss = g.combat.activeBoss;
            const bossHp = boss.hp;
            let normal = g.enemies.find((e) => !e.boss);
            if (!normal) {
                g._spawnOne(g.currentWave.pool, 1, 1);
                normal = g.enemies[g.enemies.length - 1];
            }
            const orbsBeforeInstant = g.expOrbs.length;
            g.cheat.state.instantKill = true;
            g._updateEnemies(0.01, 1, 1);
            g.cheat.state.instantKill = false;
            const instant = {
                normalRemoved: normal ? !g.enemies.includes(normal) : false,
                bossLoss: (bossHp - boss.hp) / boss.maxHp,
                keptExp: g.expOrbs.length > orbsBeforeInstant
            };
            const killsBefore = g.kills;
            const orbsBeforeClear = g.expOrbs.length;
            g.cheat.runAction('clear');
            g._updateEnemies(0, 1, 1);
            return {
                ...instant,
                clearKills: g.kills > killsBefore,
                clearExp: g.expOrbs.length > orbsBeforeClear
            };
        });
        assert.equal(killCheats.normalRemoved, true);
        assert.ok(killCheats.bossLoss >= 0.2);
        assert.equal(killCheats.keptExp, true);
        assert.equal(killCheats.clearKills, true);
        assert.equal(killCheats.clearExp, true);
        const bomberWarned = await page.evaluate(async () => {
            const g = window.__vsGame;
            const { Enemy } = await import('./src/entities.js');
            const { ENEMIES } = await import('./src/data.js');
            const bomber = new Enemy(g.player.x + 20, g.player.y, ENEMIES.BOMBER, 1, 1);
            bomber.fuseArmed = true;
            bomber.fuseTimer = bomber.type.fuseTime - 0.29;
            const before = g.combat.telegraphs.length;
            bomber.update(0.02, g);
            return bomber.fuseWarned && g.combat.telegraphs.length > before;
        });
        assert.equal(bomberWarned, true);
        const perf = await page.evaluate(() => {
            const g = window.__vsGame;
            const mult = g._computeDifficultyMults();
            const weapon = g.player.weapons[0];
            weapon.affixes.push({ id: 'ignite', quality: 'legendary', value: 20 });
            weapon.affixes.push({ id: 'frost', quality: 'legendary', value: 14 });
            g.affixes.recalculate(g.player);
            for (let i = g.enemies.length; i < 300; i++)
                g._spawnOne(g.currentWave.pool, mult.hpMult, mult.dmgMult);
            for (const enemy of g.enemies) {
                enemy.maxHp = Math.max(enemy.maxHp, 10000);
                enemy.hp = enemy.maxHp;
                enemy.takeDamage(10, g);
            }
            return {
                enemies: g.enemies.length,
                burning: g.enemies.filter((e) => e.burnTimer > 0).length,
                slowed: g.enemies.filter((e) => e.slowTimer > 0).length,
                projectileCap: 480
            };
        });
        assert.ok(perf.burning >= 290 && perf.slowed >= 290, JSON.stringify(perf));
        await page.waitForTimeout(2500);
        perf.fps = await page.evaluate(() => window.__vsGame.fpsMeter.fps);
        perf.pools = await page.evaluate(() => ({
            text: window.__vsGame.pools.floatingText.stats(),
            particles: window.__vsGame.pools.particle.stats()
        }));
        await shot(page, 'personal-busy.png');

        await page.evaluate(() => window.__SURV_DEBUG__.killPlayer());
        await page.waitForTimeout(400);
        assert.equal(await page.locator('#gameOver').isVisible(), true);
        assert.equal(await page.locator('.rank-badge').count(), 1);
        assert.equal(await page.locator('#rollingCoins').count(), 1);
        await shot(page, 'personal-gameover.png');
        const banked = await page.evaluate(() => window.__vsGame.save.meta.wallet);
        assert.ok(banked >= 99999);
        await page.click('#btnRetry');
        await page.waitForTimeout(250);
        // 个人版：重开会送开局三选一，先选掉再断言回到 playing。
        if (await page.locator('#levelUpMenu').isVisible()) {
            await page.locator('#upgradeOptions .upgrade-option').first().click();
            await page.waitForTimeout(150);
        }
        assert.equal(await page.evaluate(() => window.__vsGame.state), 'playing');

        await page.reload();
        await page.waitForTimeout(300);
        const persisted = await page.evaluate(() => ({
            attack: window.__vsGame.save.meta.upgrades.attack,
            invincible: window.__vsGame.save.cheats.invincible,
            discovered: Object.keys(window.__vsGame.save.meta.discoveredAffixes).length
        }));
        assert.equal(persisted.attack, 1);
        assert.equal(persisted.invincible, true);
        assert.ok(persisted.discovered > 0);

        const mobile = await browser.newPage({
            viewport: { width: 390, height: 844 },
            isMobile: true,
            hasTouch: true
        });
        mobile.on('pageerror', (e) => errors.push(e.message));
        await mobile.goto(url);
        await mobile.waitForFunction(() => !!window.__vsGame);
        await mobile.evaluate(() =>
            localStorage.setItem(
                'vs_clone_save_v2',
                JSON.stringify({
                    flags: { howToSeen: true, tutorialDone: true, pwaPromptSeen: true },
                    settings: { locale: 'zh' }
                })
            )
        );
        await mobile.reload();
        await mobile.waitForFunction(() => window.__vsGame?.save.settings.locale === 'zh');
        await mobile.waitForTimeout(250);
        await shot(mobile, 'personal-mobile.png');
        assert.equal(await mobile.locator('#btnMeta').innerText(), '永久强化');
        await mobile.tap('#btnAffixes');
        await mobile.evaluate(async () => {
            const g = window.__vsGame;
            const { AFFIXES } = await import('./src/affix.js');
            for (const def of AFFIXES) g.save.meta.discoveredAffixes[def.id] = 'epic';
            g.affixes.showCollection();
        });
        assert.equal(await mobile.locator('.affix-card').count(), 42);
        assert.equal(await mobile.locator('.affix-card p').count(), 42);
        const affixLayout = await mobile.evaluate(() => ({
            pageWidth: document.documentElement.scrollWidth,
            viewport: window.innerWidth,
            cardWidth: document.querySelector('#affixCollectionScreen .collection-card')
                .clientWidth,
            cardScroll: document.querySelector('#affixCollectionScreen .collection-card')
                .scrollWidth
        }));
        assert.ok(affixLayout.pageWidth <= affixLayout.viewport, JSON.stringify(affixLayout));
        assert.ok(affixLayout.cardScroll <= affixLayout.cardWidth + 1, JSON.stringify(affixLayout));
        await shot(mobile, 'personal-mobile-affixes.png');
        await mobile.tap('#affixCollectionScreen [data-close]');
        const sizes = await mobile
            .locator('#btnMeta, #btnDailyRewards, #btnAffixes, #btnStart')
            .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
        assert.ok(sizes.every((h) => h >= 44));
        await mobile.tap('#btnStart');
        // 个人版：开局三选一，选掉后开始测试。
        await mobile.waitForTimeout(250);
        if (await mobile.locator('#levelUpMenu').isVisible()) {
            await mobile.locator('#upgradeOptions .upgrade-option').first().tap();
            await mobile.waitForTimeout(150);
        }
        // 全屏浮动摇杆：屏幕中央（非摇杆待命区）按下并拖动即可移动。
        const joystickResult = await mobile.evaluate(() => {
            const g = window.__vsGame;
            const container = document.getElementById('gameContainer');
            const fire = (type, x, y) => {
                const touch = new Touch({
                    identifier: 9,
                    target: container,
                    clientX: x,
                    clientY: y
                });
                container.dispatchEvent(
                    new TouchEvent(type, {
                        changedTouches: [touch],
                        touches: type === 'touchend' ? [] : [touch],
                        bubbles: true,
                        cancelable: true
                    })
                );
            };
            fire('touchstart', 200, 500);
            fire('touchmove', 200, 420); // 向上拖
            const moved = g.input.touchVec.y < -0.3;
            const floated = document.getElementById('joystickBase').style.top !== '';
            fire('touchend', 200, 420);
            const released =
                g.input.touchVec.x === 0 &&
                g.input.touchVec.y === 0 &&
                document.getElementById('joystickBase').style.top === '';
            return { moved, floated, released };
        });
        assert.deepEqual(joystickResult, { moved: true, floated: true, released: true });
        await mobile
            .locator('#bottomLeft')
            .dispatchEvent('pointerdown', { pointerType: 'touch', pointerId: 55, bubbles: true });
        await mobile.waitForTimeout(3100);
        await mobile
            .locator('#bottomLeft')
            .dispatchEvent('pointerup', { pointerType: 'touch', pointerId: 55, bubbles: true });
        assert.equal(await mobile.locator('#cheatPanel').isVisible(), true);
        await mobile.tap('[data-cheat="close"]');
        await mobile.tap('#cheatIcon');
        await mobile.waitForTimeout(250);
        const cheatSizes = await mobile
            .locator('.cheat-panel button')
            .evaluateAll((els) =>
                els.map((e) => ({ key: e.dataset.cheat, height: e.getBoundingClientRect().height }))
            );
        assert.ok(
            cheatSizes.every((b) => b.height >= 44),
            JSON.stringify(cheatSizes)
        );
        const pinchHidden = await mobile.evaluate(() => {
            const container = document.getElementById('gameContainer');
            const fire = (type, pointerId, x) =>
                container.dispatchEvent(
                    new PointerEvent(type, {
                        pointerType: 'touch',
                        pointerId,
                        clientX: x,
                        clientY: 300,
                        bubbles: true
                    })
                );
            fire('pointerdown', 101, 100);
            fire('pointerdown', 102, 200);
            fire('pointermove', 101, 40);
            fire('pointerup', 101, 40);
            fire('pointerup', 102, 200);
            return (
                window.__vsGame.save.cheats.iconVisible === false &&
                getComputedStyle(document.getElementById('cheatIcon')).display === 'none'
            );
        });
        assert.equal(pinchHidden, true);
        await shot(mobile, 'personal-mobile-cheats.png');
        await mobile.close();

        assert.deepEqual(errors, []);
        console.log(
            JSON.stringify(
                {
                    ok: true,
                    persisted,
                    performance: perf,
                    consoleErrors: errors.length,
                    mobileButtons: sizes.length + cheatSizes.length
                },
                null,
                2
            )
        );
    } finally {
        await browser.close();
        server.kill('SIGTERM');
    }
}
main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
});
