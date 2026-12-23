/**
 * @module cheat
 * Persistent personal-play cheats and their touch-friendly floating controls.
 * The simulation only reads isActive(); all DOM, gestures and actions live here.
 */
import { BALANCE, CONFIG } from './config.js';
import { BOSSES, PASSIVES, UNLOCKS, WEAPONS } from './data.js';
import { Weapon } from './weapons.js';
import { saveSave } from './storage.js';
import { t } from './i18n.js';
import { qualityIndex } from './affix.js';
import { iconHtml } from './art.js';

const TOGGLES = Object.freeze([
    ['invincible', 'cheatInvincible'],
    ['instantKill', 'cheatInstantKill'],
    ['attackSpeed', 'cheatAttackSpeed'],
    ['noCooldown', 'cheatNoCooldown'],
    ['moveSpeed', 'cheatMoveSpeed']
]);
const ACTIONS = Object.freeze([
    ['god', 'cheatGod'],
    ['levels', 'cheatLevels'],
    ['gold', 'cheatGold'],
    ['experience', 'cheatExperience'],
    ['boss', 'cheatSummonBoss'],
    ['waves', 'cheatWaves'],
    ['clear', 'cheatClear']
]);

export class CheatSystem {
    constructor(game) {
        this.game = game;
        this.state = game.save.cheats;
        this.dragged = false;
        this.titleTaps = [];
        this.pointers = new Map();
        this.mount();
        this.bindEntryGestures();
        this.refresh();
        this.applyIconPosition();
    }

    isActive(key) {
        return !!this.state[key];
    }

    mount() {
        const container = document.getElementById('gameContainer');
        this.icon = document.createElement('button');
        this.icon.id = 'cheatIcon';
        this.icon.className = 'cheat-icon';
        this.icon.type = 'button';
        this.icon.innerHTML = iconHtml('skill');
        this.icon.setAttribute('aria-label', t('cheatPanel'));
        container.appendChild(this.icon);

        this.panel = document.createElement('section');
        this.panel.id = 'cheatPanel';
        this.panel.className = 'cheat-panel pop-in';
        this.panel.style.display = 'none';
        this.panel.setAttribute('role', 'dialog');
        this.panel.setAttribute('aria-label', t('cheatPanel'));
        container.appendChild(this.panel);

        this.icon.addEventListener('click', (event) => {
            if (this.dragged) {
                event.preventDefault();
                this.dragged = false;
                return;
            }
            this.toggle();
        });
        this.bindDragging();
        this.panel.addEventListener('click', (event) => {
            const button = event.target.closest('[data-cheat]');
            if (!button) return;
            const key = button.dataset.cheat;
            if (key === 'close') this.toggle(false);
            else if (TOGGLES.some(([id]) => id === key)) this.toggleCheat(key);
            else this.runAction(key);
        });
    }

    renderPanel() {
        const toggles = TOGGLES.map(
            ([
                key,
                label
            ]) => `<button class="cheat-row" data-cheat="${key}" aria-pressed="${this.isActive(key)}">
            <span>${t(label)}</span><i class="status-light ${this.isActive(key) ? 'on' : ''}"></i>
            <small>${this.isActive(key) ? t('enabled') : t('disabled')}</small>
        </button>`
        ).join('');
        const actions = ACTIONS.map(
            ([key, label]) =>
                `<button class="cheat-action" data-cheat="${key}">${t(label)}</button>`
        ).join('');
        this.panel.innerHTML = `<header><strong>${iconHtml('skill')} ${t('cheatPanel')}</strong><button data-cheat="close" aria-label="${t('close')}">×</button></header>
            <div class="cheat-grid">${actions}</div><div class="cheat-toggles">${toggles}</div>
            <p>${t('cheatHint')}</p>`;
    }

    refresh() {
        this.renderPanel();
        this.icon.style.display = this.state.iconVisible === false ? 'none' : 'flex';
        if (this.state.iconVisible === false) this.panel.style.display = 'none';
    }

    toggle(force) {
        const open = typeof force === 'boolean' ? force : this.panel.style.display === 'none';
        if (open && !this.game.player && !this.game.enemies) return;
        this.panel.style.display = open ? 'block' : 'none';
        if (open) this.refresh();
    }

    toggleCheat(key) {
        this.state[key] = !this.state[key];
        saveSave(this.game.save);
        this.game.affixes?.recalculate();
        this.refresh();
        this.notify(t(key === 'invincible' && this.state[key] ? 'godModeOn' : 'cheatUpdated'));
    }

    runAction(key) {
        const g = this.game;
        if (!g.player && key !== 'gold') {
            this.notify(t('startRunFirst'));
            return;
        }
        switch (key) {
            case 'god':
                this.god();
                break;
            case 'levels':
                g.player.level += BALANCE.CHEAT_LEVELS;
                g.player.expToNext = Math.floor(
                    g.player.expToNext * Math.pow(BALANCE.EXP_GROWTH, BALANCE.CHEAT_LEVELS)
                );
                g.player.recalculateStats();
                break;
            case 'gold':
                g.meta.addCoins(BALANCE.CHEAT_GOLD);
                g.ui.updateHud(g);
                break;
            case 'experience':
                g.player.gainExp(Math.max(1, g.player.expToNext - g.player.exp));
                break;
            case 'boss': {
                const defs = Object.values(BOSSES);
                const def = defs[Math.floor(Math.random() * defs.length)];
                g._spawnBoss(
                    def,
                    g._computeDifficultyMults().hpMult,
                    g._computeDifficultyMults().dmgMult
                );
                break;
            }
            case 'waves':
                g.waveBonus = (g.waveBonus || 0) + BALANCE.CHEAT_WAVES;
                break;
            case 'clear':
                for (const enemy of g.enemies) enemy.hp = 0;
                break;
        }
        saveSave(g.save);
        this.notify(t(`cheatDone_${key}`));
    }

    god() {
        const g = this.game;
        const unlocked = new Set(g.achievements.unlockedStartingWeapons());
        const unlockable = new Set(
            Object.values(UNLOCKS)
                .map((entry) => entry.weapon)
                .filter(Boolean)
        );
        const defs = Object.values(WEAPONS).filter(
            (d) => !unlockable.has(d.id) || unlocked.has(d.id)
        );
        const best = Math.max(...defs.map((d) => qualityIndex(d.quality)));
        const pool = defs.filter((d) => qualityIndex(d.quality) === best);
        const def = pool[Math.floor(Math.random() * pool.length)];
        let weapon = g.player.weapons.find((w) => w.id === def.id);
        if (!weapon) {
            if (g.player.weapons.length >= CONFIG.MAX_WEAPONS) {
                let lowest = 0;
                for (let i = 1; i < g.player.weapons.length; i++) {
                    if (
                        qualityIndex(g.player.weapons[i].def.quality) <
                        qualityIndex(g.player.weapons[lowest].def.quality)
                    )
                        lowest = i;
                }
                g.player.weapons.splice(lowest, 1);
            }
            weapon = new Weapon(def);
            g.player.weapons.push(weapon);
        }
        while (weapon.level < CONFIG.WEAPON_MAX_LEVEL) {
            weapon.levelUp();
            g.affixes.onWeaponLevel(weapon);
        }
        for (const id of def.requiredPassives || []) {
            if (g.player.passives[id]) continue;
            const passive = Object.values(PASSIVES).find((p) => p.id === id);
            if (!passive) continue;
            const ids = Object.keys(g.player.passives);
            if (ids.length >= CONFIG.MAX_PASSIVES) {
                const removable = ids.find((pid) => !(def.requiredPassives || []).includes(pid));
                if (removable) delete g.player.passives[removable];
            }
            g.player.addPassive(passive);
        }
        g.achievements.onWeaponMaxed();
        g.affixes.recalculate();
        g.createParticles(g.player.x, g.player.y, '#ffd24d', 40);
        g.shake(0.6);
    }

    notify(message) {
        this.game._announce(message);
        let toast = document.getElementById('cheatToast');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'cheatToast';
            toast.className = 'cheat-toast';
            document.getElementById('gameContainer').appendChild(toast);
        }
        toast.textContent = message;
        toast.classList.add('visible');
        clearTimeout(this.toastTimer);
        this.toastTimer = setTimeout(() => toast.classList.remove('visible'), 1500);
    }

    bindEntryGestures() {
        const title = document.getElementById('startTitle');
        title?.addEventListener('click', () => {
            const now = performance.now();
            this.titleTaps = this.titleTaps.filter(
                (time) => now - time < BALANCE.CHEAT_TITLE_WINDOW_MS
            );
            this.titleTaps.push(now);
            if (this.titleTaps.length >= BALANCE.CHEAT_TITLE_TAPS) {
                this.titleTaps.length = 0;
                this.state.iconVisible = true;
                this.toggle(true);
            }
        });
        const hp = document.getElementById('bottomLeft');
        const cancel = () => clearTimeout(this.holdTimer);
        hp?.addEventListener('pointerdown', (event) => {
            if (event.target.closest('.chip')) return;
            cancel();
            this.holdTimer = setTimeout(() => {
                this.state.iconVisible = true;
                this.toggle(true);
            }, BALANCE.CHEAT_HOLD_MS);
        });
        hp?.addEventListener('pointerup', cancel);
        hp?.addEventListener('pointercancel', cancel);
        hp?.addEventListener('pointerleave', cancel);

        const container = document.getElementById('gameContainer');
        container.addEventListener('pointerdown', (event) => {
            if (event.pointerType === 'touch')
                this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
            if (this.pointers.size === 2) this.pinchDistance = this.currentPinchDistance();
        });
        container.addEventListener('pointermove', (event) => {
            if (!this.pointers.has(event.pointerId)) return;
            this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
            if (this.pointers.size === 2 && this.pinchDistance) {
                const next = this.currentPinchDistance();
                if (Math.abs(next - this.pinchDistance) > 45) {
                    this.state.iconVisible = !this.state.iconVisible;
                    saveSave(this.game.save);
                    this.pinchDistance = next;
                    this.refresh();
                }
            }
        });
        const release = (event) => {
            this.pointers.delete(event.pointerId);
            if (this.pointers.size < 2) this.pinchDistance = 0;
        };
        container.addEventListener('pointerup', release);
        container.addEventListener('pointercancel', release);
    }

    currentPinchDistance() {
        const [a, b] = Array.from(this.pointers.values());
        return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    }

    bindDragging() {
        this.icon.addEventListener('pointerdown', (event) => {
            this.icon.setPointerCapture(event.pointerId);
            const rect = this.icon.getBoundingClientRect();
            this.dragOrigin = {
                x: event.clientX,
                y: event.clientY,
                left: rect.left,
                top: rect.top
            };
            this.dragged = false;
        });
        this.icon.addEventListener('pointermove', (event) => {
            if (!this.dragOrigin) return;
            const dx = event.clientX - this.dragOrigin.x;
            const dy = event.clientY - this.dragOrigin.y;
            if (Math.hypot(dx, dy) > 5) this.dragged = true;
            if (!this.dragged) return;
            const parent = document.getElementById('gameContainer').getBoundingClientRect();
            const left = Math.max(
                0,
                Math.min(parent.width - 52, this.dragOrigin.left - parent.left + dx)
            );
            const top = Math.max(
                0,
                Math.min(parent.height - 52, this.dragOrigin.top - parent.top + dy)
            );
            this.icon.style.left = `${left}px`;
            this.icon.style.top = `${top}px`;
            this.icon.style.right = 'auto';
        });
        const end = () => {
            if (this.dragOrigin && this.dragged) {
                const parent = document.getElementById('gameContainer').getBoundingClientRect();
                const rect = this.icon.getBoundingClientRect();
                this.state.iconX = (rect.left - parent.left) / parent.width;
                this.state.iconY = (rect.top - parent.top) / parent.height;
                saveSave(this.game.save);
            }
            this.dragOrigin = null;
        };
        this.icon.addEventListener('pointerup', end);
        this.icon.addEventListener('pointercancel', end);
    }

    applyIconPosition() {
        if (!Number.isFinite(this.state.iconX) || !Number.isFinite(this.state.iconY)) return;
        this.icon.style.left = `${Math.max(0, Math.min(0.95, this.state.iconX)) * 100}%`;
        this.icon.style.top = `${Math.max(0, Math.min(0.95, this.state.iconY)) * 100}%`;
        this.icon.style.right = 'auto';
    }
}
