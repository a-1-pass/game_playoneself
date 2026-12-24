#!/usr/bin/env node
/* Mobile visual verification for the generated raster-art edition. */
'use strict';
const path = require('path');
const fs = require('fs');
const net = require('net');
const assert = require('assert/strict');
const { spawn } = require('child_process');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(ROOT, 'docs', 'screenshots');

function freePort() {
    return new Promise((resolve, reject) => {
        const socket = net.createServer();
        socket.on('error', reject);
        socket.listen(0, () => {
            const port = socket.address().port;
            socket.close(() => resolve(port));
        });
    });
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
        const page = await browser.newPage({
            viewport: { width: 390, height: 844 },
            isMobile: true,
            hasTouch: true,
            deviceScaleFactor: 1
        });
        page.on('pageerror', (error) => errors.push(error.message));
        page.on('console', (message) => {
            if (message.type() === 'error') errors.push(message.text());
        });
        await page.addInitScript(() => {
            localStorage.setItem(
                'vs_clone_save_v2',
                JSON.stringify({
                    flags: { howToSeen: true, tutorialDone: true, pwaPromptSeen: true },
                    settings: { locale: 'zh' },
                    cheats: { iconVisible: false }
                })
            );
        });
        await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
        await page.waitForFunction(() => !!window.__vsGame);
        await page.evaluate(() =>
            Promise.all(Array.from(document.images).map((img) => img.decode().catch(() => {})))
        );
        await page.screenshot({ path: path.join(SHOTS, 'art-mobile-menu.png') });

        await page.tap('#btnStage');
        await page.screenshot({ path: path.join(SHOTS, 'art-mobile-stages.png') });
        await page.tap('#stageClose');
        await page.tap('#btnStart');
        await page.waitForTimeout(250);
        assert.equal(await page.locator('#levelUpMenu').isVisible(), true);
        assert.equal(await page.locator('.upgrade-icon img').count(), 3);
        await page.screenshot({ path: path.join(SHOTS, 'art-mobile-upgrade.png') });
        await page.locator('.upgrade-option').first().tap();
        await page.waitForTimeout(1400);
        await page.screenshot({ path: path.join(SHOTS, 'art-mobile-early.png') });

        const touch = await page.evaluate(() => {
            const g = window.__vsGame;
            const container = document.getElementById('gameContainer');
            const fire = (type, x, y) => {
                const point = new Touch({
                    identifier: 19,
                    target: container,
                    clientX: x,
                    clientY: y
                });
                container.dispatchEvent(
                    new TouchEvent(type, {
                        changedTouches: [point],
                        touches: type === 'touchend' ? [] : [point],
                        bubbles: true,
                        cancelable: true
                    })
                );
            };
            fire('touchstart', 315, 520);
            fire('touchmove', 275, 450);
            const moved = g.input.touchVec.x < -0.2 && g.input.touchVec.y < -0.2;
            const floated = document.getElementById('joystickBase').style.top !== '';
            fire('touchend', 275, 450);
            return {
                moved,
                floated,
                released: g.input.touchVec.x === 0 && g.input.touchVec.y === 0
            };
        });
        assert.deepEqual(touch, { moved: true, floated: true, released: true });

        await page.evaluate(async () => {
            const g = window.__vsGame;
            const { Enemy, assignLateSkill } = await import('./src/entities.js');
            const { BOSSES, ENEMIES, WEAPONS } = await import('./src/data.js');
            const { Weapon } = await import('./src/weapons.js');
            g.state = 'playing';
            g.ui.hideLevelUp();
            g.cheat.state.invincible = true;
            g.player.expToNext = 1e9;
            g.player.level = 16;
            g.player.weapons = [
                new Weapon(WEAPONS.WHIP),
                new Weapon(WEAPONS.MAGIC_WAND),
                new Weapon(WEAPONS.ORBIT),
                new Weapon(WEAPONS.FROST_NOVA)
            ];
            for (const weapon of g.player.weapons) {
                weapon.level = 3;
            }
            g.player.passives = {};
            const { PASSIVES } = await import('./src/data.js');
            g.player.addPassive(PASSIVES.ARMOR);
            g.player.addPassive(PASSIVES.MOVESPEED);
            g.player.addPassive(PASSIVES.GROWTH);
            g.waveNumber = 8;
            g.gameTime = 510;
            g.enemies = [];
            g.expOrbs = [];
            const defs = Object.values(ENEMIES);
            for (let i = 0; i < 58; i++) {
                const angle = (i / 58) * Math.PI * 2;
                const radius = 120 + (i % 4) * 66;
                const enemy = new Enemy(
                    g.player.x + Math.cos(angle) * radius,
                    g.player.y + Math.sin(angle) * radius,
                    defs[i % defs.length],
                    100,
                    1
                );
                enemy.hp = enemy.maxHp = 50000;
                if (i % 3 === 0) assignLateSkill(enemy, 16, () => (i % 4) / 4);
                g.enemies.push(enemy);
            }
            const bossDef = Object.values(BOSSES)[2];
            g._spawnBoss(bossDef, 2, 1);
            const boss = g.enemies[g.enemies.length - 1];
            boss.x = g.player.x + 225;
            boss.y = g.player.y - 150;
            g.onBossAbility({ ...boss, type: bossDef, bossPhase: 1 });
            g._updateCamera();
        });
        await page.waitForTimeout(160);
        await page.screenshot({ path: path.join(SHOTS, 'art-mobile-pressure.png') });

        const audit = await page.evaluate(() => ({
            viewport: [innerWidth, innerHeight],
            pageWidth: document.documentElement.scrollWidth,
            brokenImages: Array.from(document.images)
                .filter((img) => img.complete && img.naturalWidth === 0)
                .map((img) => img.getAttribute('src')),
            emojiOrSvg: /[\u{1F300}-\u{1FAFF}]|\.svg/u.test(document.body.innerHTML),
            state: window.__vsGame.state,
            enemies: window.__vsGame.enemies.length
        }));
        assert.ok(audit.pageWidth <= audit.viewport[0], JSON.stringify(audit));
        assert.deepEqual(audit.brokenImages, []);
        assert.equal(audit.emojiOrSvg, false);

        // Regression matrix for short, compact and large portrait phones.
        const layouts = [];
        for (const [width, height] of [
            [320, 568],
            [360, 640],
            [430, 932]
        ]) {
            const phone = await browser.newPage({
                viewport: { width, height },
                isMobile: true,
                hasTouch: true,
                deviceScaleFactor: 1
            });
            phone.on('pageerror', (error) => errors.push(error.message));
            await phone.addInitScript(() => {
                localStorage.setItem(
                    'vs_clone_save_v2',
                    JSON.stringify({
                        flags: { howToSeen: true, tutorialDone: true, pwaPromptSeen: true },
                        settings: { locale: 'zh' },
                        cheats: { iconVisible: false }
                    })
                );
            });
            await phone.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
            await phone.waitForFunction(() => !!window.__vsGame);
            const menu = await phone.evaluate(() => {
                const card = document.querySelector('.start-card').getBoundingClientRect();
                return { top: card.top, bottom: card.bottom };
            });
            assert.ok(
                menu.top >= 0 && menu.bottom <= height,
                JSON.stringify({ width, height, menu })
            );
            if (width === 320) {
                await phone.screenshot({ path: path.join(SHOTS, 'art-small-menu.png') });
            }
            await phone.tap('#btnStart');
            await phone.waitForTimeout(200);
            assert.equal(await phone.locator('#levelUpMenu').isVisible(), true);
            await phone.locator('.upgrade-option').first().tap();
            await phone.waitForTimeout(350);
            const layout = await phone.evaluate(() => {
                const rect = (selector) => {
                    const r = document.querySelector(selector).getBoundingClientRect();
                    return {
                        left: r.left,
                        top: r.top,
                        right: r.right,
                        bottom: r.bottom,
                        width: r.width,
                        height: r.height
                    };
                };
                const container = rect('#gameContainer');
                const canvas = rect('#gameCanvas');
                const topLeft = rect('#topLeft');
                const topRight = rect('#topRight');
                const internal = document.getElementById('gameCanvas');
                return {
                    viewport: [innerWidth, innerHeight],
                    pageWidth: document.documentElement.scrollWidth,
                    container,
                    canvas,
                    topLeft,
                    topRight,
                    internal: [internal.width, internal.height]
                };
            });
            assert.equal(layout.pageWidth, width);
            assert.equal(layout.internal[0], 600);
            assert.ok(Math.abs(layout.container.width - width) < 1);
            assert.ok(Math.abs(layout.container.height - height) < 1);
            assert.ok(Math.abs(layout.canvas.width - width) < 1);
            assert.ok(Math.abs(layout.canvas.height - height) < 1);
            assert.ok(layout.topLeft.right <= layout.topRight.left, JSON.stringify(layout));
            assert.ok(layout.topLeft.top >= 0 && layout.topRight.right <= width);
            if (width === 320) {
                await phone.screenshot({ path: path.join(SHOTS, 'art-small-game.png') });
            }
            layouts.push(layout);
            await phone.close();
        }
        assert.deepEqual(errors, []);
        console.log(JSON.stringify({ ok: true, touch, audit, layouts, errors }, null, 2));
    } finally {
        await browser.close();
        server.kill('SIGTERM');
    }
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
