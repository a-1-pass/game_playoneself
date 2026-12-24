/**
 * @module forge
 * @description Smithy forging data & rules: 30 ores x 6 stat coefficients,
 * 15 part kinds x 10 AI-drawn styles, 2-step smelt -> assemble crafting,
 * and 8 equipment slots. Pure logic (no DOM) so it can be unit-tested.
 *
 * Dependencies: ./config.js (BALANCE)
 *
 * Exports:
 *   - ORE_COLORS, ORES, pickOre, STATS, PART_KINDS, EQUIP_TYPES, EQUIP_SLOTS, ORE_BONUS
 *   - oreBonusLines(oreId, roll), oreBonusRange(oreId), oreStats(oreId, roll)
 *   - rollOre(oreId, rng), addOre(save, oreId, rng), consumeOreRoll(save, oreId)
 *   - oreRollGrade(roll), partStats(oreId, kind, rng, roll), previewEquipment(...)
 *   - smeltOre(state, oreId, rng), assembleEquipment(state, selection, rng)
 *   - equipItem(state, equipId), unequipSlot(state, slot)
 *   - totalEquippedStats(state), forgeName(equipment)
 */
import { BALANCE } from './config.js';

export const ORE_COLORS = Object.freeze([
    { id: 'white', label: '白色', css: '#edf2f8' },
    { id: 'green', label: '绿色', css: '#46d977' },
    { id: 'blue', label: '蓝色', css: '#38b6ff' },
    { id: 'purple', label: '紫色', css: '#b96cff' },
    { id: 'gold', label: '金色', css: '#ffcb47' },
    { id: 'red', label: '红色', css: '#ff4f5e' }
]);

const ORE_NAMES = Object.freeze({
    white: ['石英', '月珍珠', '白晶簇', '方解石', '白云石'],
    green: ['祖母绿', '绿玉髓', '翡翠簇', '绿萤石', '孔雀石'],
    blue: ['蓝宝石', '海蓝宝', '冰晶簇', '蓝晶石', '青金石'],
    purple: ['紫水晶', '紫晶簇', '紫龙晶', '紫锂辉', '萤石'],
    gold: ['金块', '琥珀', '太阳石', '黄玉', '金辉石'],
    red: ['红宝石', '血玉', '赤铁簇', '红尖晶', '朱砂']
});

/** 30 ore definitions. weight / ability stay null pending user design. */
export const ORES = Object.freeze(
    ORE_COLORS.flatMap((color, ci) =>
        ORE_NAMES[color.id].map((name, ni) => ({
            id: `${color.id}-${ni + 1}`,
            name,
            color: color.id,
            css: color.css,
            icon: `./assets/ui/ores/ore-${String(ci * 5 + ni + 1).padStart(2, '0')}.webp`,
            weight: null,
            ability: null
        }))
    )
);

/** Placeholder draw: uniform across all 30 ores until weights are assigned. */
export function pickOre(rng = Math.random) {
    const weighted = ORES.filter((ore) => ore.weight > 0);
    const pool = weighted.length ? weighted : ORES;
    if (!weighted.length) return pool[Math.floor(rng() * pool.length)];
    const total = pool.reduce((sum, ore) => sum + ore.weight, 0);
    let roll = rng() * total;
    for (const ore of pool) {
        roll -= ore.weight;
        if (roll <= 0) return ore;
    }
    return pool[pool.length - 1];
}

/** Six balanced dimensions used by ore coefficients and part attributes. */
export const STATS = Object.freeze([
    { id: 'speed', label: '移速', unit: '%', scale: 0.4, precision: 1 },
    { id: 'hp', label: '生命值', unit: '', scale: 4, precision: 0 },
    { id: 'attack', label: '攻击', unit: '%', scale: 0.8, precision: 1 },
    { id: 'exp', label: '经验', unit: '%', scale: 0.6, precision: 1 },
    { id: 'regen', label: '生命恢复', unit: '/秒', scale: 0.08, precision: 2 },
    { id: 'defense', label: '防御', unit: '', scale: 0.6, precision: 0 }
]);

export const STAT_IDS = Object.freeze(STATS.map((s) => s.id));

/**
 * Ore coefficients: 0 means the ore does not grant that dimension.
 * White = 1 line (1-2), green = 2 (2-4), blue = 3 (4-6),
 * purple = 4 (6-8), gold = 5 (8-10), red = 6 (10-12).
 * Each tier's 5 ores specialise in different dimensions so players can target builds.
 */
export const ORE_BONUS = Object.freeze({
    // 白色：1 条属性，系数 2
    'white-1': { attack: 2 },
    'white-2': { regen: 1 },
    'white-3': { defense: 2 },
    'white-4': { exp: 2 },
    'white-5': { speed: 2 },
    // 绿色：2 条属性，系数 2-4
    'green-1': { hp: 3, defense: 3 },
    'green-2': { regen: 3, hp: 2 },
    'green-3': { defense: 4, hp: 2 },
    'green-4': { exp: 3, speed: 2 },
    'green-5': { attack: 3, regen: 2 },
    // 蓝色：3 条属性，系数 4-6
    'blue-1': { attack: 5, exp: 4, speed: 4 },
    'blue-2': { speed: 6, regen: 4, exp: 4 },
    'blue-3': { defense: 6, hp: 5, regen: 4 },
    'blue-4': { attack: 5, defense: 5, hp: 4 },
    'blue-5': { exp: 6, attack: 4, regen: 4 },
    // 紫色：4 条属性，系数 6-8
    'purple-1': { attack: 7, exp: 6, regen: 6, speed: 6 },
    'purple-2': { defense: 8, hp: 7, regen: 6, attack: 6 },
    'purple-3': { attack: 8, hp: 6, speed: 7, defense: 6 },
    'purple-4': { speed: 8, exp: 7, attack: 6, regen: 6 },
    'purple-5': { exp: 8, defense: 7, regen: 6, hp: 6 },
    // 金色：5 条属性，系数 8-10
    'gold-1': { attack: 10, hp: 9, defense: 9, exp: 8, speed: 8 },
    'gold-2': { exp: 10, regen: 9, speed: 9, attack: 8, hp: 8 },
    'gold-3': { attack: 10, regen: 9, hp: 9, exp: 8, defense: 8 },
    'gold-4': { defense: 10, hp: 10, regen: 9, speed: 8, attack: 8 },
    'gold-5': { speed: 10, attack: 9, exp: 9, regen: 8, hp: 8 },
    // 红色：6 条属性全开，系数 10-12
    'red-1': { attack: 12, speed: 10, exp: 10, hp: 10, regen: 10, defense: 10 },
    'red-2': { hp: 12, regen: 12, defense: 10, attack: 10, speed: 10, exp: 10 },
    'red-3': { defense: 12, hp: 11, attack: 11, regen: 10, speed: 10, exp: 10 },
    'red-4': { attack: 12, defense: 11, speed: 11, exp: 10, hp: 10, regen: 10 },
    'red-5': { exp: 12, attack: 11, regen: 11, speed: 11, hp: 10, defense: 10 }
});

/**
 * 15 part kinds, 10 AI-generated styles each (150 sprites in assets/ui/forge/).
 * factor = how strongly this part scales the ore's coefficients.
 * oneHanded = true for grip styles 1-5; false for 6-10 (two-handed weapons).
 */
export const PART_KINDS = Object.freeze({
    grip: {
        label: '握把',
        factor: 0.85,
        styles: [
            '皮缠短柄',
            '布缠短柄',
            '骨雕短柄',
            '黄铜短柄',
            '符文短柄',
            '橡木长柄',
            '精铁长柄',
            '编皮长柄',
            '龙骨长柄',
            '水晶长柄'
        ]
    },
    blade: {
        label: '剑身',
        factor: 1.25,
        styles: [
            '阔刃直剑',
            '弯月军刀',
            '细长刺剑',
            '锯齿砍刀',
            '双叉刃',
            '巨剑宽刃',
            '斧戟刃',
            '长枪尖',
            '烈焰刃',
            '雷鸣刃'
        ]
    },
    guard: {
        label: '护手',
        factor: 0.9,
        styles: [
            '十字护手',
            '飞翼护手',
            '圆盾护手',
            '螺旋铜护手',
            '荆棘护手',
            '新月护手',
            '符文盘护手',
            '兽首护手',
            '晶簇护手',
            '鎏金护手'
        ]
    },
    helmshell: {
        label: '盔体',
        factor: 1.1,
        styles: [
            '铁锅盔',
            '圆皮帽',
            '钢胄盔',
            '双角盔',
            '法师兜帽',
            '骑士闭盔',
            '木盔',
            '金冠盔',
            '水晶穹盔',
            '龙鳞盔'
        ]
    },
    helmcrest: {
        label: '顶饰',
        factor: 0.8,
        styles: [
            '红羽饰',
            '双弯角',
            '钢脊鳍',
            '宝石冠',
            '叶环',
            '火焰冠',
            '羽翼饰',
            '燕尾旗',
            '金光环',
            '鹿角饰'
        ]
    },
    cuirass: {
        label: '胸甲',
        factor: 1.15,
        styles: [
            '皮甲衣',
            '锁链甲',
            '钢板胸甲',
            '鳞片甲',
            '镶边长袍',
            '青铜护胸',
            '符文板甲',
            '毛皮大衣',
            '晶缕甲',
            '龙鳞胸甲'
        ]
    },
    pauldron: {
        label: '肩甲',
        factor: 0.9,
        styles: [
            '圆皮肩垫',
            '层叠钢肩',
            '尖刺肩甲',
            '飞翼肩甲',
            '毛皮披肩',
            '黄铜鳞肩',
            '水晶肩甲',
            '犄角肩甲',
            '叶脉肩甲',
            '金狮肩甲'
        ]
    },
    bootbody: {
        label: '鞋身',
        factor: 1.0,
        styles: [
            '皮靴',
            '布鞋',
            '钢胫甲',
            '毛皮靴',
            '精灵软靴',
            '钉扣靴',
            '符文靴',
            '水晶靴',
            '龙鳞靴',
            '金战靴'
        ]
    },
    bootsole: {
        label: '鞋底',
        factor: 0.85,
        styles: [
            '平皮底',
            '木屐底',
            '铁钉底',
            '符文弹簧底',
            '兽爪底',
            '水晶底',
            '飞翼底',
            '尖刺底',
            '苔藓底',
            '鎏金底'
        ]
    },
    shieldface: {
        label: '盾面',
        factor: 1.1,
        styles: [
            '圆木盾',
            '鸢盾',
            '熨斗盾',
            '小圆盾',
            '塔盾',
            '八角盾',
            '叶形盾',
            '水晶盾',
            '烈焰盾',
            '龙鳞盾'
        ]
    },
    shieldemblem: {
        label: '盾徽',
        factor: 0.85,
        styles: [
            '星芒徽',
            '狮首徽',
            '新月徽',
            '橡叶徽',
            '日轮徽',
            '狼首徽',
            '晶石徽',
            '飞翼徽',
            '符文环徽',
            '王冠徽'
        ]
    },
    ringband: {
        label: '戒圈',
        factor: 0.8,
        styles: [
            '素金圈',
            '绞银圈',
            '青铜圈',
            '皮绳圈',
            '符文圈',
            '荆棘圈',
            '编丝圈',
            '晶嵌圈',
            '龙鳞圈',
            '王室圈'
        ]
    },
    ringgem: {
        label: '宝石',
        factor: 1.0,
        styles: [
            '圆红宝',
            '方祖母绿',
            '泪滴蓝宝',
            '星切紫晶',
            '钻石',
            '月珍珠',
            '琥珀石',
            '椭圆黄玉',
            '六棱晶',
            '心形宝石'
        ]
    },
    neckchain: {
        label: '链身',
        factor: 0.8,
        styles: [
            '皮绳',
            '金链',
            '银链',
            '编绳',
            '木珠链',
            '铁环链',
            '晶珠链',
            '荆棘藤',
            '珍珠链',
            '符文链'
        ]
    },
    neckpendant: {
        label: '吊坠',
        factor: 1.0,
        styles: [
            '晶簇坠',
            '新月坠',
            '日轮坠',
            '狼牙坠',
            '符文牌',
            '星芒坠',
            '叶脉坠',
            '龙爪坠',
            '宝石章',
            '小提灯'
        ]
    }
});

export const PART_KIND_IDS = Object.freeze(Object.keys(PART_KINDS));

/** Equipment recipes and slot binding. */
export const EQUIP_TYPES = Object.freeze({
    weapon: { label: '武器', parts: ['grip', 'blade', 'guard'], slots: ['weapon'] },
    helmet: { label: '头盔', parts: ['helmshell', 'helmcrest'], slots: ['helmet'] },
    armor: { label: '盔甲', parts: ['cuirass', 'pauldron'], slots: ['armor'] },
    boots: { label: '鞋子', parts: ['bootbody', 'bootsole'], slots: ['boots'] },
    shield: { label: '盾牌', parts: ['shieldface', 'shieldemblem'], slots: ['shield'] },
    ring: { label: '戒指', parts: ['ringband', 'ringgem'], slots: ['ring1', 'ring2'] },
    necklace: { label: '项链', parts: ['neckchain', 'neckpendant'], slots: ['necklace'] }
});

export const EQUIP_TYPE_IDS = Object.freeze(Object.keys(EQUIP_TYPES));

export const EQUIP_SLOTS = Object.freeze([
    { id: 'helmet', label: '头盔' },
    { id: 'necklace', label: '项链' },
    { id: 'armor', label: '盔甲' },
    { id: 'weapon', label: '武器' },
    { id: 'shield', label: '盾牌' },
    { id: 'ring1', label: '戒指 1' },
    { id: 'ring2', label: '戒指 2' },
    { id: 'boots', label: '鞋子' }
]);

const ORE_BY_ID = Object.fromEntries(ORES.map((o) => [o.id, o]));
const COLOR_LABEL = Object.freeze({
    white: '白',
    green: '绿',
    blue: '蓝',
    purple: '紫',
    gold: '金',
    red: '红'
});

function roundTo(value, precision) {
    const p = Math.pow(10, precision);
    return Math.round(value * p) / p;
}

/**
 * Roll a purity multiplier within [ORE_ROLL_MIN, ORE_ROLL_MAX] for one ore.
 * The rolled value is persisted with the ore so its attributes stay fixed
 * until that specific ore is smelted.
 */
export function rollOre(oreId, rng = Math.random) {
    const roll = BALANCE.ORE_ROLL_MIN + rng() * (BALANCE.ORE_ROLL_MAX - BALANCE.ORE_ROLL_MIN);
    return { oreId, roll, stats: oreStats(oreId, roll) };
}

/** Convert a purity multiplier into the ore's actual stat values. */
export function oreStats(oreId, roll = 1) {
    const bonus = ORE_BONUS[oreId] || {};
    const stats = {};
    for (const s of STATS) {
        const c = bonus[s.id];
        if (!(c > 0)) continue;
        stats[s.id] = roundTo(c * s.scale * roll, s.precision);
    }
    return stats;
}

/** Return the min/max attribute range of an ore type across the purity band. */
export function oreBonusRange(oreId) {
    const bonus = ORE_BONUS[oreId] || {};
    return STATS.filter((s) => bonus[s.id] > 0).map((s) => ({
        id: s.id,
        label: s.label,
        unit: s.unit,
        coefficient: bonus[s.id],
        min: roundTo(bonus[s.id] * s.scale * BALANCE.ORE_ROLL_MIN, s.precision),
        base: roundTo(bonus[s.id] * s.scale, s.precision),
        max: roundTo(bonus[s.id] * s.scale * BALANCE.ORE_ROLL_MAX, s.precision)
    }));
}

/** Return the ore's non-zero coefficient lines in STATS order, scaled by roll. */
export function oreBonusLines(oreId, roll = 1) {
    const bonus = ORE_BONUS[oreId] || {};
    return STATS.filter((s) => bonus[s.id] > 0).map((s) => ({
        id: s.id,
        label: s.label,
        unit: s.unit,
        coefficient: bonus[s.id],
        value: roundTo(bonus[s.id] * s.scale * roll, s.precision)
    }));
}

/** Purity grade for UI feedback (also stored on mined parts). */
export function oreRollGrade(roll) {
    if (roll >= 1.15) return { id: 'perfect', label: '极品', css: '#ff6b7a' };
    if (roll >= 1.05) return { id: 'fine', label: '优良', css: '#ffcb47' };
    if (roll >= 0.95) return { id: 'normal', label: '普通', css: '#9ec6e8' };
    return { id: 'poor', label: '劣等', css: '#9aa4b2' };
}

/** Add one mined ore with its own rolled purity; keeps oreRolls in sync with ores. */
export function addOre(save, oreId, rng = Math.random) {
    const ore = ORE_BY_ID[oreId];
    const meta = save?.meta;
    if (!ore || !meta) return { ok: false, reason: 'invalid_ore' };
    const rolled = rollOre(oreId, rng);
    const counts = (meta.ores ||= {});
    const rolls = (meta.oreRolls ||= {});
    counts[oreId] = (counts[oreId] || 0) + 1;
    (rolls[oreId] ||= []).push(rolled.roll);
    return { ok: true, ...rolled, grade: oreRollGrade(rolled.roll) };
}

/** Peek at the purity of the next ore that will be consumed for smelting. */
export function peekOreRoll(save, oreId) {
    const list = save?.meta?.oreRolls?.[oreId];
    return list && list.length ? list[list.length - 1] : 1;
}

/**
 * Pop one stored purity roll when an ore is consumed.
 * Legacy saves without oreRolls fall back to 1.0 (no variance).
 */
export function consumeOreRoll(save, oreId) {
    const list = save?.meta?.oreRolls?.[oreId];
    if (list && list.length) return list.pop();
    return 1;
}

export function partSprite(kind, style) {
    return `./assets/ui/forge/${kind}-${String(style).padStart(2, '0')}.webp`;
}

export function partName(kind, style) {
    return PART_KINDS[kind]?.styles[style - 1] || '未知配件';
}

/**
 * Roll attributes for one smelted part from the ore's coefficient table.
 * Only non-zero ore dimensions appear; value = coefficient * stat scale *
 * ore purity roll * part factor * small smelt variance (0.95-1.05).
 */
export function partStats(oreId, kind, rng = Math.random, roll = 1) {
    const bonus = ORE_BONUS[oreId] || {};
    const factor = PART_KINDS[kind]?.factor || 1;
    const stats = {};
    for (const s of STATS) {
        const c = bonus[s.id];
        if (!(c > 0)) continue;
        const variance =
            BALANCE.FORGE_VARIANCE_MIN +
            rng() * (BALANCE.FORGE_VARIANCE_MAX - BALANCE.FORGE_VARIANCE_MIN);
        stats[s.id] = roundTo(c * s.scale * roll * factor * variance, s.precision);
    }
    return stats;
}

/** Sum two stat objects using the precision of each stat. */
export function addStats(a, b) {
    const out = { ...a };
    for (const s of STATS) {
        if (b[s.id] > 0) out[s.id] = roundTo((out[s.id] || 0) + b[s.id], s.precision);
    }
    return out;
}

/** Pure preview of assembling the selected parts (no state mutation). */
export function previewEquipment(parts) {
    if (!parts || !parts.length) return null;
    let stats = {};
    for (const p of parts) stats = addStats(stats, p.stats || {});
    const colorCounts = {};
    let dominant = 'white';
    for (const p of parts) {
        const ore = ORE_BY_ID[p.oreId];
        if (!ore) continue;
        colorCounts[ore.color] = (colorCounts[ore.color] || 0) + 1;
        if (COLOR_ORDER.indexOf(ore.color) > COLOR_ORDER.indexOf(dominant)) dominant = ore.color;
    }
    const sameColor = Object.keys(colorCounts).length === 1 && parts.length > 1;
    if (sameColor) {
        const boosted = {};
        for (const s of STATS) {
            if (stats[s.id] > 0) {
                boosted[s.id] = roundTo(stats[s.id] * BALANCE.FORGE_SAME_COLOR_BONUS, s.precision);
            }
        }
        stats = boosted;
    }
    return { stats, sameColor, dominant: dominant || 'white' };
}

const COLOR_ORDER = ['white', 'green', 'blue', 'purple', 'gold', 'red'];

/** Derive a readable equipment name from its dominant ore color and primary style. */
export function forgeName(typeId, parts, dominantColor) {
    const primary = parts[Math.min(1, parts.length - 1)];
    const style = partName(primary.kind, primary.style);
    if (typeId === 'weapon') {
        const grip = parts.find((p) => p.kind === 'grip');
        const hand = grip && grip.style >= 6 ? '双手' : '单手';
        return `${COLOR_LABEL[dominantColor] || '白'}色${hand}${style}剑`;
    }
    return `${COLOR_LABEL[dominantColor] || '白'}色${style}${EQUIP_TYPES[typeId].label}`;
}

/** Ensure save.meta.forge exists and return it. */
export function forgeState(save) {
    const meta = save?.meta;
    if (!meta) return null;
    meta.oreRolls ||= {};
    meta.forge ||= { parts: [], equipment: [], equipped: {} };
    meta.forge.parts ||= [];
    meta.forge.equipment ||= [];
    meta.forge.equipped ||= {};
    return meta.forge;
}

function nextId(prefix, list) {
    let max = 0;
    for (const item of list) {
        const m = /^(\d+)$/.exec(String(item.id).slice(prefix.length));
        if (m) max = Math.max(max, Number(m[1]));
    }
    return `${prefix}${String(max + 1).padStart(4, '0')}`;
}

/**
 * Smelt one owned ore into one random part.
 * Returns { ok, part?, reason? }. Caller persists the save.
 */
export function smeltOre(save, oreId, rng = Math.random) {
    const state = forgeState(save);
    const ore = ORE_BY_ID[oreId];
    if (!state || !ore) return { ok: false, reason: 'invalid_ore' };
    const counts = (save.meta.ores ||= {});
    if ((counts[oreId] || 0) < 1) return { ok: false, reason: 'no_ore' };
    counts[oreId] -= 1;
    const roll = consumeOreRoll(save, oreId);
    const kind = PART_KIND_IDS[Math.floor(rng() * PART_KIND_IDS.length)];
    const style = 1 + Math.floor(rng() * 10);
    const part = {
        id: nextId('p', state.parts),
        kind,
        style,
        oreId,
        roll,
        grade: oreRollGrade(roll).id,
        stats: partStats(oreId, kind, rng, roll)
    };
    state.parts.push(part);
    return { ok: true, part };
}

/**
 * Assemble selected parts into a wearable equipment item.
 * `selection` = { type, parts: { [kind]: partId } }.
 * Returns { ok, equipment?, reason? }. Caller persists the save.
 */
export function assembleEquipment(save, selection) {
    const state = forgeState(save);
    const recipe = EQUIP_TYPES[selection?.type];
    if (!state || !recipe) return { ok: false, reason: 'invalid_type' };
    const chosen = [];
    for (const kind of recipe.parts) {
        const id = selection.parts?.[kind];
        const part = state.parts.find((p) => p.id === id && p.kind === kind);
        if (!part) return { ok: false, reason: 'missing_part', kind };
        chosen.push(part);
    }
    const preview = previewEquipment(chosen);
    const equipment = {
        id: nextId('e', state.equipment),
        type: selection.type,
        name: forgeName(selection.type, chosen, preview.dominant),
        twoHanded:
            selection.type === 'weapon' &&
            Boolean(chosen.find((p) => p.kind === 'grip')?.style >= 6),
        parts: chosen.map((p) => ({ ...p })),
        stats: preview.stats,
        sameColor: preview.sameColor,
        dominant: preview.dominant,
        createdAt: Date.now()
    };
    const used = new Set(chosen.map((p) => p.id));
    state.parts = state.parts.filter((p) => !used.has(p.id));
    state.equipment.push(equipment);
    return { ok: true, equipment };
}

/** Equip an item into its slot(s); enforces two-handed weapon / shield exclusion. */
export function equipItem(save, equipId) {
    const state = forgeState(save);
    const item = state?.equipment.find((e) => e.id === equipId);
    if (!item) return { ok: false, reason: 'missing_item' };
    const slots = EQUIP_TYPES[item.type].slots;
    const equipped = state.equipped;
    const displaced = [];
    if (item.type === 'weapon' && item.twoHanded && equipped.shield) {
        displaced.push(equipped.shield);
        equipped.shield = null;
    }
    if (item.type === 'shield' && equipped.weapon) {
        const current = state.equipment.find((e) => e.id === equipped.weapon);
        if (current?.twoHanded) {
            displaced.push(current.id);
            equipped.weapon = null;
        }
    }
    // Rings have two slots: fill a free one first, otherwise replace ring1.
    const targetSlots =
        item.type === 'ring' ? [slots.find((s) => !equipped[s]) || slots[0]] : slots;
    for (const slot of targetSlots) {
        if (equipped[slot]) displaced.push(equipped[slot]);
        equipped[slot] = item.id;
    }
    return {
        ok: true,
        slots: targetSlots,
        displaced: [...new Set(displaced)].filter((id) => !targetSlots.includes(id))
    };
}

/** Unequip a slot, returning the item to the equipment bag (it never leaves it). */
export function unequipSlot(save, slot) {
    const state = forgeState(save);
    if (!state || !EQUIP_SLOTS.some((s) => s.id === slot)) return false;
    state.equipped[slot] = null;
    return true;
}

/** Sum attributes of all currently equipped items. */
export function totalEquippedStats(save) {
    const state = forgeState(save);
    let stats = {};
    if (!state) return stats;
    for (const id of new Set(Object.values(state.equipped).filter(Boolean))) {
        const item = state.equipment.find((e) => e.id === id);
        if (item) stats = addStats(stats, item.stats);
    }
    return stats;
}

export function statsHtml(stats, maxLines = 6) {
    return STATS.filter((s) => stats?.[s.id] > 0)
        .slice(0, maxLines)
        .map(
            (s) =>
                `<span class="forge-stat" data-stat="${s.id}">${s.label} +${stats[s.id]}${s.unit}</span>`
        )
        .join('');
}
