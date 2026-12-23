/**
 * @module combat
 * Run-level combat feedback: combo, hit-stop, boss phases, pooled telegraphs,
 * elite chests and reward presentation. Entity simulation remains in main.js.
 */
import { BALANCE, CONFIG, formatNumber } from './config.js';
import { Pool } from './pool.js';
import { t } from './i18n.js';
import { iconHtml } from './art.js';

function resetTelegraph(o, x, y, radius, color, delay, fn) {
    o.x = x;
    o.y = y;
    o.radius = radius;
    o.color = color;
    o.life = delay;
    o.maxLife = delay;
    o.fn = fn;
    o.shouldRemove = false;
}

export function runRating(game) {
    const score =
        game.kills + game.gameTime * 4 + (game.run?.maxCombo || 0) * 12 + game.player.level * 30;
    if (score >= BALANCE.RATING_THRESHOLDS[3]) return 'SSS';
    if (score >= BALANCE.RATING_THRESHOLDS[2]) return 'S';
    if (score >= BALANCE.RATING_THRESHOLDS[1]) return 'A';
    if (score >= BALANCE.RATING_THRESHOLDS[0]) return 'B';
    return 'C';
}

export class CombatDirector {
    constructor(game) {
        this.game = game;
        this.telegraphs = [];
        this.telegraphPool = new Pool(() => ({}), resetTelegraph, {
            maxSize: BALANCE.TELEGRAPH_CAP,
            prealloc: 8
        });
        this.chests = [];
        this.hitStop = 0;
        this.combo = 0;
        this.comboTimer = 0;
        this.activeBoss = null;
        this.mountHud();
    }

    mountHud() {
        const ui = document.getElementById('ui');
        this.comboEl = document.createElement('div');
        this.comboEl.id = 'comboHud';
        this.comboEl.className = 'combo-hud';
        this.comboEl.style.display = 'none';
        ui.appendChild(this.comboEl);
        this.bossHud = document.getElementById('bossHud');
        this.pulse = document.createElement('div');
        this.pulse.id = 'comboGoldPulse';
        this.pulse.className = 'combo-gold-pulse';
        document.getElementById('gameContainer').appendChild(this.pulse);
    }

    reset() {
        for (const o of this.telegraphs) this.telegraphPool.release(o);
        this.telegraphs.length = 0;
        this.chests.length = 0;
        this.hitStop = 0;
        this.combo = 0;
        this.comboTimer = 0;
        this.activeBoss = null;
        this.comboEl.style.display = 'none';
        if (this.bossHud) this.bossHud.style.display = 'none';
        this.closeChest();
    }

    consumeHitStop(dt) {
        if (this.hitStop <= 0) return false;
        this.hitStop = Math.max(0, this.hitStop - dt);
        return true;
    }

    getComboWindow() {
        return BALANCE.COMBO_WINDOW * (1 + (this.game.player?.affixStats?.comboWindowPct || 0));
    }

    onDamage(enemy, damage, opts = {}) {
        const g = this.game;
        const actual = Math.max(0, damage);
        g.run.maxDamage = Math.max(g.run.maxDamage || 0, actual);
        if (opts.crit && this.hitStop <= 0 && !g.save.settings.reducedMotion) {
            this.hitStop = BALANCE.HIT_STOP_SECONDS;
            g.shake(BALANCE.CRIT_SHAKE);
        }
        const steal = g.player?.affixStats?.lifestealPct || 0;
        if (steal > 0 && actual > 0) g.player.heal(actual * steal);
        if (enemy.boss) this.activeBoss = enemy;
    }

    onKill(enemy) {
        const g = this.game;
        this.combo = this.comboTimer > 0 ? this.combo + 1 : 1;
        this.comboTimer = this.getComboWindow();
        g.run.maxCombo = Math.max(g.run.maxCombo || 0, this.combo);
        g.meta.onKill(enemy);
        const eliteHeal = g.player?.affixStats?.eliteHealPct || 0;
        if (enemy.elite && eliteHeal > 0) g.player.heal(g.player.maxHp * eliteHeal);
        if (this.combo === BALANCE.COMBO_GOLD_THRESHOLD) this.goldPulse();
        if (enemy.elite && Math.random() < BALANCE.CHEST_DROP_CHANCE && this.chests.length < 12) {
            this.chests.push({ x: enemy.x, y: enemy.y, size: 22, phase: Math.random() * 6 });
        }
        const explosion = g.player?.affixStats?.killExplosionPct || 0;
        if (explosion > 0 && !enemy.fromKillExplosion) {
            const radius = 90 * g.player.getAreaMult();
            const damage = Math.max(10, g.player.getDamageMult() * 12) * explosion;
            for (const other of g.spatial.queryRect(enemy.x, enemy.y, radius)) {
                if (other === enemy || other.hp <= 0) continue;
                if (Math.hypot(other.x - enemy.x, other.y - enemy.y) <= radius) {
                    other.fromKillExplosion = true;
                    other.takeDamage(damage, g, { quality: 'epic' });
                }
            }
            g.createParticles(enemy.x, enemy.y, '#ff9f43', 12);
        }
    }

    goldPulse() {
        if (this.game.save.settings.reducedMotion) return;
        this.pulse.classList.remove('active');
        void this.pulse.offsetWidth;
        this.pulse.classList.add('active');
    }

    setBoss(enemy) {
        this.activeBoss = enemy;
        enemy.bossPhase = 0;
        enemy.baseSize = enemy.size;
        if (this.bossHud) this.bossHud.style.display = 'block';
    }

    updateBoss() {
        const boss = this.activeBoss;
        if (!boss || boss.hp <= 0 || !this.game.enemies.includes(boss)) {
            this.activeBoss = null;
            if (this.bossHud) this.bossHud.style.display = 'none';
            return;
        }
        const ratio = Math.max(0, boss.hp / boss.maxHp);
        const phase = ratio <= 0.33 ? 2 : ratio <= 0.66 ? 1 : 0;
        if (phase > boss.bossPhase) {
            boss.bossPhase = phase;
            boss.size = boss.baseSize * (1 + phase * 0.12);
            boss.color = phase === 2 ? '#ff4f64' : '#ff9f43';
            this.game.shake(1.15);
            this.game.createParticles(boss.x, boss.y, boss.color, 32);
            this.game.ui.showBossPhase?.(phase + 1);
        }
        if (this.bossHud) {
            const fill = this.bossHud.querySelector('.boss-hp-fill');
            const label = this.bossHud.querySelector('.boss-hp-label');
            if (fill) fill.style.width = `${ratio * 100}%`;
            if (label)
                label.textContent = `${boss.type.name || boss.id} · ${t('phase')} ${boss.bossPhase + 1}`;
        }
    }

    telegraph(x, y, radius, color, fn, delay = BALANCE.TELEGRAPH_SECONDS) {
        if (this.telegraphs.length >= BALANCE.TELEGRAPH_CAP) {
            fn();
            return;
        }
        this.telegraphs.push(this.telegraphPool.acquire(x, y, radius, color, delay, fn));
    }

    update(dt) {
        if (this.comboTimer > 0) {
            this.comboTimer -= dt;
            if (this.comboTimer <= 0) this.combo = 0;
        }
        this.updateComboHud();
        this.updateBoss();
        for (let i = this.telegraphs.length - 1; i >= 0; i--) {
            const o = this.telegraphs[i];
            o.life -= dt;
            if (o.life <= 0) {
                const fn = o.fn;
                this.telegraphs.splice(i, 1);
                this.telegraphPool.release(o);
                fn();
            }
        }
        for (let i = this.chests.length - 1; i >= 0; i--) {
            const chest = this.chests[i];
            chest.phase += dt * 3;
            if (
                Math.hypot(chest.x - this.game.player.x, chest.y - this.game.player.y) <
                CONFIG.PICKUP_DISTANCE + 24
            ) {
                this.chests.splice(i, 1);
                this.openChest();
                break;
            }
        }
    }

    updateComboHud() {
        if (this.combo < 2) {
            this.comboEl.style.display = 'none';
            return;
        }
        this.comboEl.style.display = 'flex';
        this.comboEl.innerHTML = `<strong>${formatNumber(this.combo)}</strong><span>连击</span><i style="height:${Math.min(100, (this.comboTimer / this.getComboWindow()) * 100)}%"></i>`;
        this.comboEl.classList.toggle('hot', this.combo >= BALANCE.COMBO_GOLD_THRESHOLD);
    }

    render(ctx) {
        for (const o of this.telegraphs) {
            const progress = 1 - o.life / o.maxLife;
            ctx.save();
            ctx.globalAlpha = 0.25 + progress * 0.45;
            ctx.fillStyle = o.color;
            ctx.strokeStyle = '#fff8';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(o.x, o.y, o.radius * (0.85 + progress * 0.15), 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
        }
        for (const chest of this.chests) {
            const y = chest.y + Math.sin(chest.phase) * 4;
            ctx.save();
            ctx.translate(chest.x, y);
            ctx.fillStyle = '#ffb347';
            ctx.strokeStyle = '#5c3246';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.roundRect(-20, -15, 40, 32, 7);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#fff3a0';
            ctx.fillRect(-3, -15, 6, 32);
            ctx.restore();
        }
    }

    openChest() {
        if (this.game.state !== 'playing') return;
        this.game.state = 'levelup';
        let host = document.getElementById('chestScreen');
        if (!host) {
            host = document.createElement('div');
            host.id = 'chestScreen';
            host.className = 'overlay chest-screen';
            document.getElementById('gameContainer').appendChild(host);
        }
        host.innerHTML = `<div class="chest-modal pop-in"><div class="chest-art" id="chestArt"><div class="chest-lid"></div><div class="chest-box">${iconHtml('coin')}</div><div class="chest-burst"></div></div>
            <h2>${t('eliteChest')}</h2><p id="chestReward">${t('chestReady')}</p>
            <button class="btn primary" id="openChestBtn">${t('openChest')}</button>
            <button class="btn ghost" id="closeChestBtn" style="display:none">${t('continue')}</button></div>`;
        host.style.display = 'flex';
        host.querySelector('#openChestBtn').addEventListener('click', (event) => {
            const openButton = event.currentTarget;
            openButton.disabled = true;
            host.querySelector('#chestArt').classList.add('opening');
            this.game.audio.achievement();
            setTimeout(() => {
                const reward = this.grantChestReward();
                host.querySelector('#chestReward').textContent = reward;
                host.querySelector('#closeChestBtn').style.display = 'inline-flex';
                openButton.style.display = 'none';
            }, BALANCE.CHEST_OPEN_MS);
        });
        host.querySelector('#closeChestBtn').addEventListener('click', () => this.closeChest());
    }

    grantChestReward() {
        const roll = Math.random();
        if (roll < 0.4) {
            const candidates = this.game.player.weapons.filter(
                (w) => w.level < CONFIG.WEAPON_MAX_LEVEL
            );
            if (candidates.length) {
                const weapon = candidates[Math.floor(Math.random() * candidates.length)];
                weapon.levelUp();
                this.game.affixes.onWeaponLevel(weapon);
                return `${weapon.name} Lv.${weapon.level}`;
            }
        }
        if (roll < 0.75) {
            const reward = this.game.affixes.randomReward();
            if (reward)
                return `${t('newAffix')}: ${t(`affix_${reward.affix.id}`)} +${reward.affix.value}`;
        }
        const baseCoins = 200 + Math.floor(Math.random() * 301);
        const coins = Math.round(
            baseCoins * (1 + (this.game.player?.affixStats?.chestGoldPct || 0))
        );
        this.game.meta.addCoins(coins);
        return `金币 +${coins}`;
    }

    closeChest() {
        const host = document.getElementById('chestScreen');
        if (host) host.style.display = 'none';
        if (
            this.game.state === 'levelup' &&
            !document.getElementById('levelUpMenu')?.style.display.includes('flex')
        ) {
            this.game.state = 'playing';
            this.game.lastTime = performance.now();
        }
    }
}
