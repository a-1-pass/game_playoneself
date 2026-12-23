/**
 * @module meta
 * Permanent upgrades, seven-day check-in, daily quests and per-run events.
 * No network clock or account is assumed: all progress belongs to this browser.
 */
import { BALANCE, formatNumber } from './config.js';
import { saveSave } from './storage.js';
import { t } from './i18n.js';
import { iconHtml } from './art.js';

const META_KEYS = Object.freeze(['attack', 'health', 'speed', 'experience', 'fortune']);
const META_ICONS = Object.freeze({
    attack: 'might',
    health: 'heart',
    speed: 'boots',
    experience: 'crystal',
    fortune: 'coin'
});
const EVENTS = Object.freeze(['doubleExp', 'coinRain', 'earlyBoss']);

export function localDateKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

export function metaUpgradeCost(level) {
    return Math.floor(BALANCE.META_BASE_COST * Math.pow(BALANCE.META_COST_GROWTH, level));
}

export function createDailyQuests(date = localDateKey()) {
    return [
        {
            id: 'kills',
            progress: 0,
            target: BALANCE.DAILY_KILL_TARGET,
            reward: BALANCE.DAILY_REWARD_BASE,
            claimed: false
        },
        {
            id: 'survive',
            progress: 0,
            target: BALANCE.DAILY_SURVIVE_TARGET,
            reward: BALANCE.DAILY_REWARD_BASE * 2,
            claimed: false
        },
        {
            id: 'coins',
            progress: 0,
            target: BALANCE.DAILY_COIN_TARGET,
            reward: BALANCE.DAILY_REWARD_BASE * 2,
            claimed: false
        }
    ].map((q) => ({ ...q, date }));
}

export class MetaSystem {
    constructor(game) {
        this.game = game;
        this.data = game.save.meta;
        this.ensureQuests();
        this.host = null;
        this.eventHost = null;
        this._lastQuestSecond = -1;
    }

    ensureQuests() {
        const today = localDateKey();
        if (this.data.quests.date !== today || this.data.quests.items.length !== 3) {
            this.data.quests = { date: today, items: createDailyQuests(today) };
            saveSave(this.game.save);
        }
    }

    applyPlayer(player) {
        player.metaLevels = this.data.upgrades;
        player.affixStats ||= {};
        player.recalculateStats();
    }

    startRun() {
        this.ensureQuests();
        this._lastQuestSecond = -1;
        this.runEvent = EVENTS[Math.floor(Math.random() * EVENTS.length)];
        this.eventTime = 0;
        this.coinRainTimer = 0;
        const g = this.game;
        if (this.runEvent === 'earlyBoss') {
            g.stageBosses = g.stageBosses.map((b) => ({
                ...b,
                spawnAt: Math.max(20, Math.floor(b.spawnAt * BALANCE.EVENT_BOSS_TIME_MULT))
            }));
        }
        this.showEvent(this.runEvent);
    }

    showEvent(event) {
        if (!this.eventHost) {
            this.eventHost = document.createElement('div');
            this.eventHost.id = 'runEventBanner';
            this.eventHost.className = 'run-event-banner pop-in';
            document.getElementById('gameContainer').appendChild(this.eventHost);
        }
        this.eventHost.innerHTML = `<span>${iconHtml('star')} ${t('randomEvent')}</span><strong>${t(`event_${event}`)}</strong>`;
        this.eventHost.style.display = 'flex';
    }

    tick(dt) {
        const g = this.game;
        if (this.runEvent === 'doubleExp' && g.gameTime <= BALANCE.EVENT_EXP_SECONDS) {
            g.run.expEventMult = 2;
        } else {
            g.run.expEventMult = 1;
        }
        if (this.runEvent === 'coinRain' && g.gameTime <= BALANCE.EVENT_COIN_SECONDS) {
            this.coinRainTimer -= dt;
            if (this.coinRainTimer <= 0) {
                this.coinRainTimer = 0.25;
                this.addCoins(5);
                const a = Math.random() * Math.PI * 2;
                g.createParticles(
                    g.player.x + Math.cos(a) * 50,
                    g.player.y + Math.sin(a) * 50,
                    '#ffd24d',
                    3
                );
            }
        }
        const second = Math.floor(g.gameTime);
        if (second !== this._lastQuestSecond) {
            this._lastQuestSecond = second;
            const quest = this.data.quests.items.find((q) => q.id === 'survive');
            if (quest) quest.progress = Math.max(quest.progress, second);
            if (second % 5 === 0) saveSave(g.save);
        }
    }

    addCoins(amount) {
        const p = this.game.player;
        const metaMult = 1 + (this.data.upgrades.fortune || 0) * BALANCE.META_COIN_PER_LEVEL;
        const affixMult = 1 + (p?.affixStats?.coinPct || 0);
        const gained = Math.max(0, Math.round(amount * metaMult * affixMult));
        this.game.runCoins = (this.game.runCoins || 0) + gained;
        const quest = this.data.quests.items.find((q) => q.id === 'coins');
        if (quest) quest.progress = Math.max(quest.progress, this.game.runCoins);
        return gained;
    }

    onKill(enemy) {
        this.addCoins(enemy.boss ? BALANCE.COIN_BOSS_BONUS : BALANCE.COIN_BASE_DROP);
        const quest = this.data.quests.items.find((q) => q.id === 'kills');
        if (quest) quest.progress++;
        if (enemy.boss && this.runEvent === 'earlyBoss') this.addCoins(BALANCE.COIN_BOSS_BONUS);
    }

    finishRun() {
        if (this.game.run.metaSettled) return 0;
        this.game.run.metaSettled = true;
        const earned = this.game.runCoins || 0;
        this.data.wallet += earned;
        saveSave(this.game.save);
        this.updateWalletBadge();
        return earned;
    }

    buy(key) {
        if (!META_KEYS.includes(key)) return false;
        const level = this.data.upgrades[key] || 0;
        if (level >= BALANCE.META_MAX_LEVEL) return false;
        const cost = metaUpgradeCost(level);
        if (this.data.wallet < cost) return false;
        this.data.wallet -= cost;
        this.data.upgrades[key] = level + 1;
        saveSave(this.game.save);
        this.showMeta();
        this.updateWalletBadge();
        return true;
    }

    claimCheckin() {
        const today = localDateKey();
        if (this.data.checkin.lastDate === today) return false;
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const consecutive = this.data.checkin.lastDate === localDateKey(yesterday);
        const day = consecutive ? (this.data.checkin.day % 7) + 1 : 1;
        const reward = BALANCE.CHECKIN_REWARD_BASE * day;
        this.data.checkin = { lastDate: today, day };
        this.data.wallet += reward;
        saveSave(this.game.save);
        this.showDaily();
        this.updateWalletBadge();
        return reward;
    }

    claimQuest(id) {
        const quest = this.data.quests.items.find((q) => q.id === id);
        if (!quest || quest.progress < quest.target || quest.claimed) return false;
        quest.claimed = true;
        this.data.wallet += quest.reward;
        saveSave(this.game.save);
        this.showDaily();
        this.updateWalletBadge();
        return true;
    }

    ensureHost() {
        if (this.host) return;
        this.host = document.createElement('div');
        this.host.id = 'metaScreen';
        this.host.className = 'overlay';
        this.host.style.display = 'none';
        document.getElementById('gameContainer').appendChild(this.host);
        this.host.addEventListener('click', (event) => {
            const button = event.target.closest('button');
            if (!button) return;
            if (button.dataset.close !== undefined) this.hide();
            else if (button.dataset.meta) this.buy(button.dataset.meta);
            else if (button.dataset.checkin !== undefined) this.claimCheckin();
            else if (button.dataset.quest) this.claimQuest(button.dataset.quest);
        });
    }

    walletHtml() {
        return `<div class="wallet-pill">${iconHtml('coin')} <strong>${formatNumber(this.data.wallet)}</strong></div>`;
    }

    updateWalletBadge() {
        const badge = document.getElementById('menuWallet');
        if (badge) badge.textContent = formatNumber(this.data.wallet);
    }

    showMeta() {
        this.ensureHost();
        const rows = META_KEYS.map((key) => {
            const level = this.data.upgrades[key] || 0;
            const maxed = level >= BALANCE.META_MAX_LEVEL;
            const cost = maxed ? t('maxed') : `金币 ${formatNumber(metaUpgradeCost(level))}`;
            return `<article class="meta-upgrade">
                <div class="meta-icon">${iconHtml(META_ICONS[key])}</div>
                <div><strong>${t(`meta_${key}`)}</strong><small>${t(`metaDesc_${key}`)}</small>
                <div class="meta-level-bar"><i style="width:${(level / BALANCE.META_MAX_LEVEL) * 100}%"></i></div>
                <span>Lv.${level}/${BALANCE.META_MAX_LEVEL}</span></div>
                <button class="btn ${maxed ? 'ghost' : 'primary'}" data-meta="${key}" ${maxed || this.data.wallet < metaUpgradeCost(level) ? 'disabled' : ''}>${cost}</button>
            </article>`;
        }).join('');
        this.host.innerHTML = `<div class="overlay-card meta-card pop-in"><h2>${t('metaTitle')}</h2>${this.walletHtml()}
            <div class="meta-list">${rows}</div><button class="btn primary" data-close>${t('close')}</button></div>`;
        this.host.style.display = 'flex';
    }

    showDaily() {
        this.ensureHost();
        this.ensureQuests();
        const checked = this.data.checkin.lastDate === localDateKey();
        const day = checked ? this.data.checkin.day : (this.data.checkin.day % 7) + 1;
        const days = Array.from({ length: 7 }, (_, i) => {
            const n = i + 1;
            return `<div class="checkin-day ${n < day || (checked && n <= day) ? 'earned' : ''} ${n === day ? 'today' : ''}">
                <span>${t('day')} ${n} 天</span><strong>金币 ${BALANCE.CHECKIN_REWARD_BASE * n}</strong></div>`;
        }).join('');
        const quests = this.data.quests.items
            .map((q) => {
                const done = q.progress >= q.target;
                return `<article class="daily-quest ${q.claimed ? 'claimed' : ''}"><div><strong>${t(`quest_${q.id}`)}</strong>
                <small>${formatNumber(Math.min(q.progress, q.target))}/${formatNumber(q.target)} · 金币 ${q.reward}</small></div>
                <button class="btn ${done && !q.claimed ? 'primary' : 'ghost'}" data-quest="${q.id}" ${!done || q.claimed ? 'disabled' : ''}>
                ${q.claimed ? t('claimed') : done ? t('claim') : t('inProgress')}</button></article>`;
            })
            .join('');
        this.host.innerHTML = `<div class="overlay-card daily-card pop-in"><h2>${t('dailySystem')}</h2>${this.walletHtml()}
            <div class="checkin-grid">${days}</div><button class="btn primary checkin-button" data-checkin ${checked ? 'disabled' : ''}>
            ${checked ? t('checkedIn') : t('checkin')}</button><h3>${t('dailyQuests')}</h3>
            <div class="daily-quests">${quests}</div><button class="btn primary" data-close>${t('close')}</button></div>`;
        this.host.style.display = 'flex';
    }

    hide() {
        if (this.host) this.host.style.display = 'none';
    }
}
