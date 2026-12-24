/**
 * @module town
 * @description Town-shaped main menu. Four buildings map to the four retained
 * start-screen actions; status badges reflect live meta/affix state. DOM-only:
 * gameplay actions stay bound in main.js via the original button ids.
 *
 * Dependencies: ./config.js, ./affix.js, ./meta.js, ./i18n.js
 *
 * Exports:
 *   - computeTownBadges(state) -> { meta, daily, affixes }
 *   - class TownMenu
 */
import { BALANCE } from './config.js';
import { AFFIXES } from './affix.js';
import { localDateKey } from './meta.js';
import { t } from './i18n.js';

/** Pure badge computation so the menu can be unit-tested without a DOM. */
export function computeTownBadges(state) {
    const {
        wallet = 0,
        checkin = {},
        quests = [],
        today = localDateKey(),
        discovered = {},
        affixTotal = AFFIXES.length
    } = state;
    const canMine = wallet >= BALANCE.MINE_COST;
    const checkedIn = checkin.lastDate === today;
    const claimableQuest = quests.some((q) => !q.claimed && q.progress >= q.target);
    const affixCount = AFFIXES.filter((a) => discovered[a.id]).length;
    return {
        meta: canMine ? t('townMineReady') : '',
        daily: !checkedIn || claimableQuest ? t('townClaimable') : '',
        affixes: `${affixCount}/${affixTotal}`
    };
}

export class TownMenu {
    constructor(game) {
        this.game = game;
        this.stage = document.getElementById('startScreen');
        this.badges = {
            meta: document.getElementById('townBadgeMeta'),
            daily: document.getElementById('townBadgeDaily'),
            affixes: document.getElementById('townBadgeAffixes')
        };
        this.buildings = Array.from(this.stage?.querySelectorAll('.town-building') || []);
        this._bindFeedback();
        this.refresh();
    }

    _bindFeedback() {
        for (const btn of this.buildings) {
            btn.addEventListener('click', () => {
                btn.classList.remove('town-picked');
                void btn.offsetWidth; // reflow so rapid taps replay the pop
                btn.classList.add('town-picked');
                clearTimeout(btn._townTimer);
                btn._townTimer = setTimeout(
                    () => btn.classList.remove('town-picked'),
                    BALANCE.TOWN_PICK_DELAY_MS
                );
            });
        }
    }

    refresh() {
        const badges = computeTownBadges({
            wallet: this.game.meta?.data?.wallet || 0,
            checkin: this.game.meta?.data?.checkin || {},
            quests: this.game.meta?.data?.quests?.items || [],
            discovered: this.game.save?.meta?.discoveredAffixes || {},
            affixTotal: AFFIXES.length
        });
        for (const [key, el] of Object.entries(this.badges)) {
            if (!el) continue;
            const text = badges[key];
            el.textContent = text;
            el.hidden = !text;
        }
    }
}
