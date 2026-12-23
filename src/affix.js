/**
 * @module affix
 * Weapon affix rolling, quality promotion, stat aggregation and collection UI.
 * Pure catalogue/math helpers are exported for tests; DOM is created lazily.
 */
import { BALANCE } from './config.js';
import { saveSave } from './storage.js';
import { t } from './i18n.js';

export const QUALITY_ORDER = Object.freeze(['common', 'rare', 'epic', 'legendary', 'mythic']);
export const QUALITY_COLORS = Object.freeze({
    common: '#f7f7f2',
    rare: '#46a5ff',
    epic: '#b968ff',
    legendary: '#ff9f43',
    mythic: '#ff4f64'
});

const A = (id, category, stat, min, max, unit = '%') => ({ id, category, stat, min, max, unit });
export const AFFIXES = Object.freeze([
    A('damage', 'attack', 'damagePct', 5, 15),
    A('critChance', 'attack', 'critChance', 2, 5),
    A('critDamage', 'attack', 'critDamage', 10, 25),
    A('attackSpeed', 'attack', 'attackSpeedPct', 4, 10),
    A('pierce', 'attack', 'pierce', 1, 2, ''),
    A('area', 'attack', 'areaPct', 5, 12),
    A('ricochet', 'attack', 'ricochet', 1, 1, ''),
    A('bossDamage', 'attack', 'bossDamagePct', 8, 20),
    A('multiStrike', 'attack', 'projectileBonus', 1, 1, ''),
    A('ignite', 'attack', 'burnPct', 8, 20),
    A('frost', 'attack', 'slowPct', 6, 14),
    A('knockback', 'attack', 'knockback', 4, 12, ''),
    A('execute', 'attack', 'executePct', 3, 8),
    A('eliteDamage', 'attack', 'eliteDamagePct', 10, 25),
    A('projectileSpeed', 'attack', 'projectileSpeedPct', 8, 18),
    A('closeCombat', 'attack', 'closeDamagePct', 8, 20),
    A('health', 'defense', 'healthPct', 6, 15),
    A('armor', 'defense', 'armor', 1, 3, ''),
    A('damageReduction', 'defense', 'damageReductionPct', 2, 5),
    A('dodge', 'defense', 'dodgeChance', 1, 3),
    A('regen', 'defense', 'regen', 0.2, 0.8, ''),
    A('thorns', 'defense', 'thornsPct', 8, 20),
    A('barrier', 'defense', 'shield', 5, 12, ''),
    A('revival', 'defense', 'revive', 1, 1, ''),
    A('healing', 'defense', 'healingPct', 10, 25),
    A('invincibility', 'defense', 'invincibilityPct', 10, 25),
    A('projectileWard', 'defense', 'projectileReductionPct', 5, 12),
    A('lastStand', 'defense', 'lowHpReductionPct', 6, 15),
    A('eliteHeal', 'defense', 'eliteHealPct', 2, 5),
    A('experience', 'utility', 'expPct', 5, 15),
    A('fortune', 'utility', 'coinPct', 5, 15),
    A('magnet', 'utility', 'magnetPct', 10, 25),
    A('moveSpeed', 'utility', 'speedPct', 3, 8),
    A('killExplosion', 'utility', 'killExplosionPct', 10, 25),
    A('lifesteal', 'utility', 'lifestealPct', 1, 3),
    A('expHeal', 'utility', 'expHealPct', 0.2, 0.6),
    A('comboWindow', 'utility', 'comboWindowPct', 10, 25),
    A('qualityLuck', 'utility', 'qualityLuckPct', 3, 8),
    A('chestGold', 'utility', 'chestGoldPct', 10, 25),
    A('orbLifetime', 'utility', 'orbLifetimePct', 15, 35),
    A('eliteHunter', 'utility', 'eliteChancePct', 15, 35),
    A('comboPower', 'utility', 'comboDamagePct', 0.1, 0.3)
]);

export const AFFIX_STATS = Object.freeze([
    'damagePct', 'critChance', 'critDamage', 'attackSpeedPct', 'pierce', 'areaPct',
    'ricochet', 'bossDamagePct', 'projectileBonus', 'burnPct', 'slowPct', 'knockback',
    'executePct', 'eliteDamagePct', 'projectileSpeedPct', 'closeDamagePct',
    'healthPct', 'armor', 'damageReductionPct', 'dodgeChance', 'regen', 'thornsPct',
    'shield', 'revive', 'healingPct', 'invincibilityPct', 'projectileReductionPct',
    'lowHpReductionPct', 'eliteHealPct', 'expPct', 'coinPct', 'magnetPct', 'speedPct',
    'killExplosionPct', 'lifestealPct', 'expHealPct', 'comboWindowPct', 'qualityLuckPct',
    'chestGoldPct', 'orbLifetimePct', 'eliteChancePct', 'comboDamagePct'
]);

export function qualityIndex(quality) {
    return Math.max(0, QUALITY_ORDER.indexOf(quality));
}

export function getAffix(id) {
    return AFFIXES.find((a) => a.id === id);
}

export function formatAffix(affix) {
    const def = getAffix(affix.id);
    if (!def) return affix.id;
    const value = affix.unit === '' || def.unit === '' ? affix.value : affix.value;
    return `${t(`affix_${affix.id}`)} +${Number(value.toFixed(2))}${def.unit}`;
}

export function emptyAffixStats() {
    const stats = {};
    for (const key of AFFIX_STATS) stats[key] = 0;
    return stats;
}

export function aggregateAffixes(player) {
    const stats = emptyAffixStats();
    for (const weapon of player?.weapons || []) {
        for (const affix of weapon.affixes || []) {
            const def = getAffix(affix.id);
            if (def) stats[def.stat] += affix.value / (def.unit === '%' ? 100 : 1);
        }
    }
    return stats;
}

export function rollAffix(quality = 'common', random = Math.random, excluded = []) {
    const pool = AFFIXES.filter((a) => !excluded.includes(a.id));
    const def = pool[Math.floor(random() * pool.length)] || AFFIXES[0];
    const q = Math.max(0, Math.min(QUALITY_ORDER.length - 1, qualityIndex(quality)));
    const scale = 1 + q * 0.65;
    const raw = (def.min + random() * (def.max - def.min)) * scale;
    const value = def.unit === '' && def.max <= 3 ? Math.max(1, Math.round(raw)) : Math.round(raw * 100) / 100;
    return { id: def.id, quality: QUALITY_ORDER[q], value };
}

export class AffixSystem {
    constructor(game) {
        this.game = game;
        this.host = null;
    }

    onWeaponLevel(weapon, player = this.game.player) {
        weapon.affixes ||= [];
        while (weapon.level >= (weapon.nextAffixLevel || 3)) {
            const threshold = weapon.nextAffixLevel || 3;
            if (!BALANCE.AFFIX_ROLL_LEVELS.includes(threshold)) break;
            this.grant(weapon, this.rollQuality(weapon.level));
            weapon.nextAffixLevel = threshold === 3 ? 5 : Infinity;
        }
        this.recalculate(player);
    }

    rollQuality(level = 1) {
        const luck = this.game.player?.affixStats?.qualityLuckPct || 0;
        const roll = Math.random() + luck + Math.min(0.25, level * 0.01);
        if (roll > 1.18) return 'mythic';
        if (roll > 1.02) return 'legendary';
        if (roll > 0.84) return 'epic';
        if (roll > 0.55) return 'rare';
        return 'common';
    }

    grant(weapon, quality = 'common', forcedId = null) {
        weapon.affixes ||= [];
        const excluded = forcedId && getAffix(forcedId)
            ? AFFIXES.filter((a) => a.id !== forcedId).map((a) => a.id)
            : [];
        const rolled = rollAffix(quality, Math.random, excluded);
        if (forcedId && getAffix(forcedId)) rolled.id = forcedId;
        const same = weapon.affixes.find((a) => a.id === rolled.id);
        if (same) {
            same.value = Math.round((same.value + rolled.value) * 100) / 100;
            if (qualityIndex(rolled.quality) > qualityIndex(same.quality)) same.quality = rolled.quality;
        } else {
            weapon.affixes.push(rolled);
        }
        this.discover(rolled);
        this.promote(weapon, rolled.quality);
        this.recalculate();
        return rolled;
    }

    promote(weapon, quality) {
        let q = qualityIndex(quality);
        while (q < QUALITY_ORDER.length - 1) {
            const matches = weapon.affixes.filter((a) => qualityIndex(a.quality) === q);
            if (matches.length < BALANCE.AFFIX_PROMOTE_COUNT) break;
            const remove = new Set(matches.slice(0, BALANCE.AFFIX_PROMOTE_COUNT));
            weapon.affixes = weapon.affixes.filter((a) => !remove.has(a));
            const upgraded = rollAffix(QUALITY_ORDER[q + 1]);
            weapon.affixes.push(upgraded);
            this.discover(upgraded);
            q++;
        }
    }

    discover(affix) {
        const discovered = this.game.save.meta.discoveredAffixes;
        const old = discovered[affix.id];
        const next = Math.max(qualityIndex(old), qualityIndex(affix.quality));
        discovered[affix.id] = QUALITY_ORDER[next];
        saveSave(this.game.save);
    }

    recalculate(player = this.game.player) {
        if (!player) return;
        player.affixStats = aggregateAffixes(player);
        player.recalculateStats?.();
    }

    randomReward() {
        const weapons = this.game.player?.weapons || [];
        if (!weapons.length) return null;
        const weapon = weapons[Math.floor(Math.random() * weapons.length)];
        return { weapon, affix: this.grant(weapon, this.rollQuality(weapon.level + 5)) };
    }

    preview(weapon) {
        if (!weapon) return t('affixUnlockHint');
        if (BALANCE.AFFIX_ROLL_LEVELS.includes(weapon.level + 1)) {
            return t('affixRollNext');
        }
        if (!weapon.affixes?.length) return t('affixUnlockHint');
        return weapon.affixes.slice(-2).map(formatAffix).join(' · ');
    }

    showCollection() {
        this.ensureHost();
        const discovered = this.game.save.meta.discoveredAffixes;
        const count = AFFIXES.filter((a) => discovered[a.id]).length;
        const cards = AFFIXES.map((def) => {
            const unlocked = !!discovered[def.id];
            const quality = unlocked ? discovered[def.id] : 'common';
            return `<article class="affix-card quality-${quality} ${unlocked ? '' : 'locked'}">
                <span class="affix-category">${t(`affixCategory_${def.category}`)}</span>
                <strong>${unlocked ? t(`affix_${def.id}`) : '???'}</strong>
                <small>${unlocked ? `${def.min}–${def.max}${def.unit}` : t('affixUnknown')}</small>
                ${unlocked ? `<p>${t(`affixDesc_${def.id}`)}</p>` : ''}
            </article>`;
        }).join('');
        this.host.innerHTML = `<div class="overlay-card collection-card">
            <h2>${t('affixCollection')} <span class="collection-count">${count}/${AFFIXES.length}</span></h2>
            <div class="affix-grid">${cards}</div>
            <button class="btn primary" data-close>${t('close')}</button>
        </div>`;
        this.host.style.display = 'flex';
        this.host.querySelector('[data-close]').addEventListener('click', () => this.hideCollection());
    }

    ensureHost() {
        if (this.host) return;
        this.host = document.createElement('div');
        this.host.id = 'affixCollectionScreen';
        this.host.className = 'overlay';
        this.host.style.display = 'none';
        document.getElementById('gameContainer').appendChild(this.host);
    }

    hideCollection() {
        if (this.host) this.host.style.display = 'none';
    }
}
