/**
 * @module mining
 * @description Smithy panel: mining plus the two-step forging flow
 * (smelt ore -> parts, assemble parts -> wearable equipment) and gear slots.
 * Art comes from AI-generated town-style scenes, wood signs and 150 part sprites.
 *
 * Dependencies: ./config.js, ./storage.js, ./i18n.js, ./forge.js
 *
 * Exports:
 *   - ORE_COLORS, ORES, pickOre(rng) (re-exported from ./forge.js)
 *   - class MiningSystem
 */
import { BALANCE, formatNumber } from './config.js';
import { saveSave } from './storage.js';
import { t } from './i18n.js';
import {
    ORE_COLORS,
    ORES,
    pickOre,
    STATS,
    PART_KINDS,
    EQUIP_TYPES,
    EQUIP_TYPE_IDS,
    EQUIP_SLOTS,
    oreBonusLines,
    oreBonusRange,
    oreRollGrade,
    peekOreRoll,
    addOre,
    partSprite,
    partName,
    previewEquipment,
    forgeState,
    smeltOre,
    assembleEquipment,
    equipItem,
    unequipSlot,
    totalEquippedStats,
    statsHtml
} from './forge.js';

export { ORE_COLORS, ORES, pickOre };

const ORE_BY_ID = Object.fromEntries(ORES.map((o) => [o.id, o]));

function purityTag(roll, prefix = '') {
    const r = Number(roll) || 1;
    const grade = oreRollGrade(r);
    return `<span class="ore-purity-tag" style="--grade-color:${grade.css}">${prefix}${t('orePurity')} ${Math.round(r * 100)}% · ${grade.label}</span>`;
}

function partChip(part) {
    const ore = ORE_BY_ID[part.oreId];
    return `<div class="forge-part-chip" style="--ore-color:${ore?.css || '#edf2f8'}">
        <img src="${partSprite(part.kind, part.style)}" alt="${partName(part.kind, part.style)}" />
        <div class="forge-part-meta">
            <strong>${partName(part.kind, part.style)}</strong>
            <small>${PART_KINDS[part.kind].label} · ${ore?.name || ''}</small>
            ${part.roll ? purityTag(part.roll) : ''}
            <span class="forge-stat-line">${statsHtml(part.stats, 6)}</span>
        </div>
    </div>`;
}

function equipmentIcon(type, parts, extraClass = '') {
    const recipe = EQUIP_TYPES[type];
    const layers = (recipe?.parts || [])
        .map((kind) => {
            const part = parts.find((p) => p.kind === kind);
            if (!part) return '';
            return `<img class="equip-layer layer-${kind}" src="${partSprite(kind, part.style)}" alt="" />`;
        })
        .join('');
    return `<div class="equip-icon equip-${type} ${extraClass}">${layers}</div>`;
}

function equipmentCard(item, extraClass = '') {
    return `<div class="forge-equip-card ${extraClass}" style="--ore-color:${ORE_BY_ID[item.dominant]?.css || '#edf2f8'}">
        ${equipmentIcon(item.type, item.parts)}
        <div class="forge-equip-meta">
            <strong>${item.name}</strong>
            ${item.twoHanded ? `<small>${t('forgeTwoHanded')}</small>` : ''}
            ${item.sameColor ? `<small class="forge-resonance">${t('forgeSameColor')}</small>` : ''}
            <span class="forge-stat-line">${statsHtml(item.stats, 6)}</span>
        </div>
    </div>`;
}

export class MiningSystem {
    constructor(game) {
        this.game = game;
        this.host = null;
        this.busy = false;
        this._timer = null;
        this.tab = 'mine';
        this.selectedOre = 'white-1';
        this.recipeType = 'weapon';
        this.selection = {};
        this._lastOre = null;
        this._lastSmelt = null;
        this._lastAssemble = null;
        this._notice = '';
    }

    get oreCounts() {
        const meta = this.game.save?.meta;
        if (!meta) return {};
        meta.ores ||= {};
        return meta.ores;
    }

    get forge() {
        return forgeState(this.game.save);
    }

    ensureHost() {
        if (this.host) return;
        this.host = document.createElement('div');
        this.host.id = 'miningScreen';
        this.host.className = 'overlay';
        this.host.style.display = 'none';
        document.getElementById('gameContainer').appendChild(this.host);
        this.host.addEventListener('click', (e) => {
            const button = e.target.closest('button');
            if (!button) return;
            const d = button.dataset;
            if (d.close !== undefined) this.hide();
            else if (d.tab) {
                this.tab = d.tab;
                this._notice = '';
                this.show();
            } else if (d.mine !== undefined) this.mine();
            else if (d.pickOre) {
                this.selectedOre = d.pickOre;
                this.tab = 'smelt';
                this.show();
            } else if (d.selectOre) {
                this.selectedOre = d.selectOre;
                this.show();
            } else if (d.smelt !== undefined) this.smelt();
            else if (d.recipeType) {
                this.recipeType = d.recipeType;
                this.selection = {};
                this._notice = '';
                this.show();
            } else if (d.selectPart) {
                const [kind, id] = d.selectPart.split('|');
                if (this.selection[kind] === id) delete this.selection[kind];
                else this.selection[kind] = id;
                this.show();
            } else if (d.assemble !== undefined) this.assemble();
            else if (d.equip) this.equip(d.equip);
            else if (d.unequip) this.unequip(d.unequip);
        });
    }

    walletHtml() {
        const wallet = this.game.meta?.data?.wallet || 0;
        return `<div class="wallet-pill">${formatNumber(wallet)} ${t('coinUnit')}</div>`;
    }

    tabsHtml() {
        const tabs = [
            ['mine', 'forgeTabMine'],
            ['smelt', 'forgeTabSmelt'],
            ['assemble', 'forgeTabAssemble'],
            ['equip', 'forgeTabEquip']
        ];
        return `<div class="forge-tabs" role="tablist">${tabs
            .map(
                ([id, key]) =>
                    `<button class="forge-tab${this.tab === id ? ' is-active' : ''}" type="button" role="tab" aria-selected="${this.tab === id}" data-tab="${id}">${t(key)}</button>`
            )
            .join('')}</div>`;
    }

    collectionHtml() {
        const counts = this.oreCounts;
        return ORE_COLORS.map((color) => {
            const cells = ORES.filter((ore) => ore.color === color.id)
                .map((ore) => {
                    const count = counts[ore.id] || 0;
                    const lines = oreBonusRange(ore.id)
                        .map((l) => `${l.label}+${l.min}~${l.max}${l.unit}`)
                        .join(' · ');
                    return `<button class="ore-cell" type="button" data-pick-ore="${ore.id}" style="--ore-color:${color.css}">
                        <img src="${ore.icon}" alt="${ore.name}" />
                        <strong>${ore.name}</strong>
                        <small>${t('mineCount')} ${count}</small>
                        <em>${lines}</em>
                    </button>`;
                })
                .join('');
            return `<section class="ore-group">
                <h3 style="--ore-color:${color.css}">${color.label}</h3>
                <div class="ore-grid">${cells}</div>
            </section>`;
        }).join('');
    }

    mineView() {
        const cost = BALANCE.MINE_COST;
        const canAfford = (this.game.meta?.data?.wallet || 0) >= cost;
        const result = this._lastOre
            ? `<div class="mine-result" style="--ore-color:${this._lastOre.css}">
                 <span>${t('mineResult')}</span>
                 <img src="${this._lastOre.icon}" alt="${this._lastOre.name}" />
                 <strong>${this._lastOre.name}</strong>
                 ${purityTag(this._lastOre.roll)}
                 <span class="forge-stat-line mine-result-stats">${statsHtml(this._lastOre.stats, 6)}</span>
               </div>`
            : '';
        return `<div class="mine-scene${this.busy ? ' is-mining' : ''}">
                <div class="mine-vein"><img src="./assets/ui/ores/ore-01.webp" alt="" /></div>
                <img class="mine-pickaxe" src="./assets/ui/pickaxe.webp" alt="" />
                <div class="mine-sparks" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
                ${result}
            </div>
            <div class="mine-action">
                <button class="mine-sign-button" type="button" data-mine ${canAfford && !this.busy ? '' : 'disabled'} aria-label="${t('mineButton')}">
                    <img src="./assets/ui/sign-mine.webp" alt="${t('mineButton')}" />
                </button>
                <div class="mine-cost">${formatNumber(cost)} ${t('coinUnit')} / ${t('mineOnce')}</div>
                <div class="mine-range-note">${t('oreRangeNote')}</div>
            </div>
            <h3 class="mine-collection-title">${t('mineCollection')}</h3>
            <div class="mine-collection">${this.collectionHtml()}</div>`;
    }

    smeltView() {
        const counts = this.oreCounts;
        const ore = ORE_BY_ID[this.selectedOre] || ORES[0];
        const selectedCount = counts[ore.id] || 0;
        const nextRoll = peekOreRoll(this.game.save, ore.id);
        const lines = oreBonusLines(ore.id, nextRoll);
        const ranges = oreBonusRange(ore.id);
        const result = this._lastSmelt
            ? `<div class="forge-scene-result" style="--ore-color:${ORE_BY_ID[this._lastSmelt.oreId]?.css || '#edf2f8'}">
                 <img src="${partSprite(this._lastSmelt.kind, this._lastSmelt.style)}" alt="" />
                 <div><strong>${partName(this._lastSmelt.kind, this._lastSmelt.style)}</strong>
                 ${purityTag(this._lastSmelt.roll)}
                 <span class="forge-stat-line">${statsHtml(this._lastSmelt.stats, 6)}</span></div>
               </div>`
            : '';
        const parts = this.forge?.parts || [];
        return `<div class="forge-view-title">${t('forgeSmeltTitle')}</div>
            <div class="forge-scene forge-scene-smelt${this.busy ? ' is-smelting' : ''}">
                <img class="forge-ore-drop" src="${ore.icon}" alt="" />
                <div class="forge-fire-flare" aria-hidden="true"></div>
                <div class="mine-sparks" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
                ${result}
            </div>
            <div class="mine-action">
                <button class="mine-sign-button" type="button" data-smelt ${selectedCount > 0 && !this.busy ? '' : 'disabled'} aria-label="${t('forgeSmeltTitle')}">
                    <img src="./assets/ui/sign-smelt.webp" alt="${t('forgeSmeltTitle')}" />
                </button>
                <div class="mine-cost">${ore.name} · ${selectedCount} · ${t('forgeSmeltCost')}</div>
            </div>
            <div class="forge-selected-ore" style="--ore-color:${ore.css}">
                <img src="${ore.icon}" alt="${ore.name}" />
                <div><strong>${t('forgeSelectOre')}：${ore.name}</strong>
                ${selectedCount > 0 ? purityTag(nextRoll, `${t('oreNextRoll')} · `) : ''}
                <span class="forge-stat-line">${lines.map((l) => `${l.label}+${l.value}${l.unit}`).join(' · ')}</span>
                <span class="forge-ore-range">${ranges.map((l) => `${l.label} +${l.min}~${l.max}${l.unit}`).join(' · ')}</span></div>
            </div>
            <h3 class="mine-collection-title">${t('forgeSelectOre')}</h3>
            <div class="forge-ore-picker">${ORES.map((o) => {
                const c = counts[o.id] || 0;
                const roll = peekOreRoll(this.game.save, o.id);
                return `<button class="forge-ore-choice${o.id === ore.id ? ' is-selected' : ''}" type="button" data-select-ore="${o.id}" ${c < 1 ? 'disabled' : ''} style="--ore-color:${o.css}">
                    <img src="${o.icon}" alt="${o.name}" />
                    <span>${o.name}</span><small>×${c}${c > 0 ? ` · ${Math.round(roll * 100)}%` : ''}</small>
                </button>`;
            }).join('')}</div>
            <h3 class="mine-collection-title">${t('forgePartsBag')}（${parts.length}）</h3>
            <div class="forge-part-bag">${parts.length ? parts.map(partChip).join('') : `<div class="forge-empty">${t('forgeNoParts')}</div>`}</div>`;
    }

    assembleView() {
        const recipe = EQUIP_TYPES[this.recipeType];
        const parts = this.forge?.parts || [];
        const chosen = recipe.parts.map((kind) => parts.find((p) => p.id === this.selection[kind]));
        const complete = chosen.every(Boolean);
        const preview = complete ? previewEquipment(chosen) : null;
        const slotsHtml = recipe.parts
            .map((kind) => {
                const available = parts.filter((p) => p.kind === kind);
                const activeId = this.selection[kind];
                return `<div class="forge-slot-row">
                    <div class="forge-slot-label">${PART_KINDS[kind].label}</div>
                    <div class="forge-slot-choices">${
                        available.length
                            ? available
                                  .map(
                                      (
                                          p
                                      ) => `<button type="button" class="forge-slot-choice${activeId === p.id ? ' is-selected' : ''}" data-select-part="${kind}|${p.id}" style="--ore-color:${ORE_BY_ID[p.oreId]?.css || '#edf2f8'}">
                            <img src="${partSprite(p.kind, p.style)}" alt="" />
                            <span>${partName(p.kind, p.style)}</span>
                            <small>${statsHtml(p.stats, 2)}</small>
                        </button>`
                                  )
                                  .join('')
                            : `<span class="forge-empty-inline">${t('forgeNoSuchPart')}</span>`
                    }</div>
                </div>`;
            })
            .join('');
        const previewHtml = complete
            ? `<div class="forge-preview-card" style="--ore-color:${ORE_BY_ID[preview.dominant]?.css || '#edf2f8'}">
                 ${equipmentIcon(this.recipeType, chosen)}
                 <div><strong>${t('forgePreview')}</strong>
                 ${preview.sameColor ? `<small class="forge-resonance">${t('forgeSameColor')}</small>` : ''}
                 <span class="forge-stat-line">${statsHtml(preview.stats, 6)}</span></div>
               </div>`
            : '';
        return `<div class="forge-view-title">${t('forgeAssembleTitle')}</div>
            <div class="forge-scene forge-scene-assemble${this.busy ? ' is-assembling' : ''}">
                <img class="forge-hammer" src="./assets/ui/pickaxe.webp" alt="" />
                <div class="mine-sparks" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
                ${previewHtml}
            </div>
            <div class="mine-action">
                <button class="mine-sign-button" type="button" data-assemble ${complete && !this.busy ? '' : 'disabled'} aria-label="${t('forgeAssembleBtn')}">
                    <img src="./assets/ui/sign-assemble.webp" alt="${t('forgeAssembleBtn')}" />
                </button>
                <div class="mine-cost">${t('forgeAssembleBtn')}</div>
            </div>
            <div class="forge-type-tabs">${EQUIP_TYPE_IDS.map(
                (id) =>
                    `<button type="button" class="forge-type-tab${id === this.recipeType ? ' is-active' : ''}" data-recipe-type="${id}">${EQUIP_TYPES[id].label}</button>`
            ).join('')}</div>
            <div class="forge-slots">${slotsHtml}</div>`;
    }

    equipView() {
        const forge = this.forge;
        const equipped = forge?.equipped || {};
        const bag = forge?.equipment || [];
        const totals = totalEquippedStats(this.game.save);
        const slotsHtml = EQUIP_SLOTS.map((s) => {
            const item = bag.find((e) => e.id === equipped[s.id]);
            return `<div class="forge-equip-slot${item ? ' is-filled' : ''}" style="--ore-color:${item ? ORE_BY_ID[item.dominant]?.css : '#5b6b85'}">
                <span class="forge-equip-slot-title">${s.label}</span>
                ${
                    item
                        ? `${equipmentIcon(item.type, item.parts)}<strong>${item.name}</strong>
                    <button type="button" class="forge-mini-btn" data-unequip="${s.id}">${t('forgeUnequipBtn')}</button>`
                        : `<span class="forge-equip-slot-empty">${t('forgeEmptySlot')}</span>`
                }
            </div>`;
        }).join('');
        return `<div class="forge-view-title">${t('forgeEquipTitle')}</div>
            <div class="forge-total-stats"><strong>${t('forgeTotalStats')}</strong>
                <span class="forge-stat-line">${
                    STATS.filter((s) => totals[s.id] > 0).length
                        ? statsHtml(totals, 6)
                        : t('forgeEmptySlot')
                }</span>
            </div>
            <div class="forge-equip-slots">${slotsHtml}</div>
            <h3 class="mine-collection-title">${t('forgeEquipBag')}（${bag.length}）</h3>
            <div class="forge-equip-bag">${
                bag.length
                    ? bag
                          .map((item) => {
                              const isEquipped = Object.values(equipped).includes(item.id);
                              return `<div class="forge-equip-entry">${equipmentCard(item, isEquipped ? 'is-equipped' : '')}
                        <button type="button" class="forge-mini-btn" data-${isEquipped ? 'unequip' : 'equip'}="${isEquipped ? EQUIP_SLOTS.find((s) => equipped[s.id] === item.id)?.id : item.id}">${isEquipped ? t('forgeUnequipBtn') : t('forgeEquipBtn')}</button></div>`;
                          })
                          .join('')
                    : `<div class="forge-empty">${t('forgeNoEquipment')}</div>`
            }</div>`;
    }

    show() {
        this.ensureHost();
        const body =
            this.tab === 'smelt'
                ? this.smeltView()
                : this.tab === 'assemble'
                  ? this.assembleView()
                  : this.tab === 'equip'
                    ? this.equipView()
                    : this.mineView();
        const notice = this._notice ? `<div class="forge-notice">${this._notice}</div>` : '';
        this.host.innerHTML = `<div class="overlay-card mining-card pop-in">
            <div class="mining-head">
                <h2>${t('miningTitle')}</h2>
                <button class="mine-back" type="button" data-close aria-label="${t('close')}">
                    <img src="./assets/ui/sign-back.webp" alt="${t('close')}" />
                </button>
            </div>
            ${this.tabsHtml()}
            ${this.walletHtml()}
            ${notice}
            ${body}
        </div>`;
        this.host.style.display = 'flex';
        document.getElementById('gameContainer')?.classList.add('smithy-open');
    }

    _playAnimation(sceneClass, duration, onDone) {
        clearTimeout(this._timer);
        this.busy = true;
        const scene = this.host.querySelector('.forge-scene, .mine-scene');
        scene?.classList.remove('is-mining', 'is-smelting', 'is-assembling');
        void scene?.offsetWidth;
        if (scene) scene.classList.add(sceneClass);
        const btn = this.host.querySelector('[data-mine], [data-smelt], [data-assemble]');
        if (btn) btn.disabled = true;
        this._timer = setTimeout(() => {
            this.busy = false;
            onDone();
            this.show();
        }, duration);
    }

    mine() {
        if (this.busy || !this.host) return false;
        const meta = this.game.meta;
        const cost = BALANCE.MINE_COST;
        if (!meta || meta.data.wallet < cost) return false;
        meta.data.wallet -= cost;
        saveSave(this.game.save);
        meta.updateWalletBadge();
        this._playAnimation('is-mining', BALANCE.MINE_ANIM_MS, () => {
            const ore = pickOre();
            const added = addOre(this.game.save, ore.id);
            this._lastOre = { ...ore, roll: added.roll, stats: added.stats, grade: added.grade };
            saveSave(this.game.save);
        });
        return true;
    }

    smelt() {
        if (this.busy || !this.forge) return false;
        const oreId = this.selectedOre;
        const result = smeltOre(this.game.save, oreId);
        if (!result.ok) return false;
        saveSave(this.game.save);
        this._playAnimation('is-smelting', BALANCE.FORGE_SMELT_ANIM_MS, () => {
            this._lastSmelt = result.part;
            this._notice = `${t('forgeSmeltResult')}：${partName(result.part.kind, result.part.style)} · ${t('forgeSaved')}`;
        });
        return true;
    }

    assemble() {
        if (this.busy || !this.forge) return false;
        const result = assembleEquipment(this.game.save, {
            type: this.recipeType,
            parts: this.selection
        });
        if (!result.ok) return false;
        this.selection = {};
        saveSave(this.game.save);
        this._playAnimation('is-assembling', BALANCE.FORGE_ASSEMBLE_ANIM_MS, () => {
            this._lastAssemble = result.equipment;
            this._notice = `${result.equipment.name} · ${t('forgeSaved')}`;
        });
        return true;
    }

    equip(id) {
        const result = equipItem(this.game.save, id);
        if (!result.ok) return false;
        this._notice = result.displaced.length ? t('forgeNoticeTwoHanded') : '';
        saveSave(this.game.save);
        this.show();
        return true;
    }

    unequip(slot) {
        if (!unequipSlot(this.game.save, slot)) return false;
        this._notice = '';
        saveSave(this.game.save);
        this.show();
        return true;
    }

    hide() {
        if (this.host) this.host.style.display = 'none';
        document.getElementById('gameContainer')?.classList.remove('smithy-open');
    }
}
