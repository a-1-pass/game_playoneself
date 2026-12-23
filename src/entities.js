/**
 * @module entities
 * @description Runtime entity classes — everything with `update(dt)` /
 * `render(ctx)` lifecycle methods lives here. All physics is frame-rate
 * independent (delta-time in seconds), and per-class state is owned, never
 * shared.
 *
 * Dependencies: `./config.js`, `./data.js`. The Weapon class is injected at
 * boot via `registerWeaponClass()` to break a circular import.
 *
 * Exports:
 *   - class Player, Enemy, Projectile, EnemyProjectile, ExpOrb,
 *           Particle, FloatingText, OrbitShard, Mine
 *   - findEnemyDef(id) — lookup helper
 *   - registerWeaponClass(cls) — DI for Weapon to avoid circular imports
 */

import { BALANCE, CONFIG, formatNumber } from './config.js';
import { ENEMIES } from './data.js';
import { getEnemyArt, getPlayerArt } from './art.js';

export class Player {
    constructor(x, y) {
        this.x = x;
        this.y = y;
        this.size = CONFIG.PLAYER_SIZE;
        this.baseMaxHp = 100;
        this.maxHp = this.baseMaxHp;
        this.hp = this.baseMaxHp;
        this.maxShield = 0;
        this.shield = 0;
        this.reviveCap = 0;
        this.revivesLeft = 0;
        this.level = 1;
        this.exp = 0;
        this.expToNext = BALANCE.EXP_BASE;
        this.weapons = [];
        this.passives = Object.create(null);
        this.invincible = false;
        this.invincibleTimer = 0;
        this.dead = false;
        this.affixStats = {};
        this.metaLevels = {};
        this.unhitTimer = 0; // seconds since last damage taken
        // 后期锁足法阵：短时间减速，离开区域后自动恢复。
        this.snareTimer = 0;
        this.snarePct = 0;
    }

    update(dt, game) {
        // Movement ---------------------------------------------------------
        const v = game.input.getMoveVector();
        if (this.snareTimer > 0) this.snareTimer = Math.max(0, this.snareTimer - dt);
        else this.snarePct = 0;
        const snareMult = this.snareTimer > 0 ? Math.max(0.25, 1 - this.snarePct) : 1;
        // iter-14: stage modifier (e.g. tundra applies 0.9 here for icy
        // footing). Defaults to 1 when no stage modifiers are present so
        // forest/crypt and unit tests that don't construct a full Game still
        // behave identically to v2.6.
        const stageSpeedMult = game.stageMods?.playerSpeedMult ?? 1;
        const cheatSpeed = game.cheat?.isActive('moveSpeed') ? BALANCE.CHEAT_MOVE_SPEED_MULT : 1;
        const speed =
            CONFIG.PLAYER_SPEED * this.getSpeedMult() * stageSpeedMult * cheatSpeed * snareMult;
        this.x += v.x * speed * dt;
        this.y += v.y * speed * dt;

        // Clamp to the playable arena. iter-10 introduced a scrolling camera,
        // so the bound is now the arena (2400×1600), not the viewport. Without
        // this clamp the player walks off into invisible space and the run
        // becomes unplayable. See docs/RUNTIME_QA_REPORT.md.
        const r = this.size;
        const W = CONFIG.ARENA_WIDTH ?? CONFIG.CANVAS_WIDTH;
        const H = CONFIG.ARENA_HEIGHT ?? CONFIG.CANVAS_HEIGHT;
        if (this.x < r) this.x = r;
        else if (this.x > W - r) this.x = W - r;
        if (this.y < r) this.y = r;
        else if (this.y > H - r) this.y = H - r;

        // Weapons ----------------------------------------------------------
        for (const w of this.weapons) w.update(dt, this, game);

        // I-frames ---------------------------------------------------------
        if (this.invincible) {
            this.invincibleTimer -= dt;
            if (this.invincibleTimer <= 0) this.invincible = false;
        }

        // Regen ------------------------------------------------------------
        const regen = this._passiveSum('hpRegen') + (this.affixStats.regen || 0);
        if (regen) this.heal(regen * dt);

        // Barrier uses one scalar and starts refilling only after a safe delay.
        if (this.maxShield > 0 && this.unhitTimer >= BALANCE.SHIELD_RECHARGE_DELAY) {
            this.shield = Math.min(
                this.maxShield,
                this.shield + this.maxShield * BALANCE.SHIELD_RECHARGE_RATE * dt
            );
        }

        // Untouchable streak timer.
        this.unhitTimer += dt;
        if (game.run) {
            if (this.unhitTimer > (game.run.longestUnhit || 0)) {
                game.run.longestUnhit = this.unhitTimer;
            }
        }
    }

    addPassive(def) {
        this.passives[def.id] ??= { def, count: 0 };
        if (this.passives[def.id].count >= CONFIG.PASSIVE_MAX_STACK) return;
        this.passives[def.id].count++;
        this.recalculateStats();
    }

    _passiveSum(key) {
        let total = 0;
        for (const id in this.passives) {
            const p = this.passives[id];
            if (p.def.effect[key] !== undefined) total += p.def.effect[key] * p.count;
        }
        return total;
    }

    _passiveMult(key) {
        let mult = 1;
        for (const id in this.passives) {
            const p = this.passives[id];
            if (p.def.effect[key] !== undefined) mult *= Math.pow(1 + p.def.effect[key], p.count);
        }
        return mult;
    }

    recalculateStats() {
        const prevMaxHp = this.maxHp;
        const prevMaxShield = this.maxShield;
        const prevReviveCap = this.reviveCap;
        const tier = Math.floor(Math.max(0, this.level - 1) / BALANCE.LEVEL_STEP);
        const levelHp = Math.pow(BALANCE.PLAYER_HP_STEP, tier);
        const metaHp = 1 + (this.metaLevels.health || 0) * BALANCE.META_HP_PER_LEVEL;
        const affixHp = 1 + (this.affixStats.healthPct || 0);
        this.maxHp = this.baseMaxHp * this._passiveMult('maxHpMult') * levelHp * metaHp * affixHp;
        this.hp += this.maxHp - prevMaxHp;
        this.hp = Math.min(this.hp, this.maxHp);
        this.maxShield = (this.affixStats.shield || 0) * levelHp;
        this.shield = Math.max(
            0,
            Math.min(this.maxShield, this.shield + Math.max(0, this.maxShield - prevMaxShield))
        );
        this.reviveCap = Math.floor(this.affixStats.revive || 0);
        this.revivesLeft = Math.min(
            this.reviveCap,
            this.revivesLeft + Math.max(0, this.reviveCap - prevReviveCap)
        );
    }

    getDamageMult() {
        const tier = Math.floor(Math.max(0, this.level - 1) / BALANCE.LEVEL_STEP);
        const levelDamage = Math.pow(BALANCE.PLAYER_DAMAGE_STEP, tier);
        const meta = 1 + (this.metaLevels.attack || 0) * BALANCE.META_ATTACK_PER_LEVEL;
        return (
            this._passiveMult('damageMult') *
            levelDamage *
            meta *
            (1 + (this.affixStats.damagePct || 0))
        );
    }
    getAreaMult() {
        return this._passiveMult('areaMult') * (1 + (this.affixStats.areaPct || 0));
    }
    getCooldownMult() {
        // cooldownMult.effect is negative (-0.08 => 8% faster). Multiply safely.
        let mult = 1;
        for (const id in this.passives) {
            const p = this.passives[id];
            const v = p.def.effect.cooldownMult;
            if (v !== undefined) mult *= Math.pow(1 + v, p.count);
        }
        mult *= Math.max(0.1, 1 - (this.affixStats.attackSpeedPct || 0));
        return Math.max(0.02, mult);
    }
    getSpeedMult() {
        const meta = 1 + (this.metaLevels.speed || 0) * BALANCE.META_SPEED_PER_LEVEL;
        return this._passiveMult('speedMult') * meta * (1 + (this.affixStats.speedPct || 0));
    }
    getExpMult() {
        const meta = 1 + (this.metaLevels.experience || 0) * BALANCE.META_EXP_PER_LEVEL;
        return this._passiveMult('expMult') * meta * (1 + (this.affixStats.expPct || 0));
    }
    getMagnetRange() {
        let mult = 1;
        for (const id in this.passives) {
            const p = this.passives[id];
            const v = p.def.effect.magnetMult;
            if (v !== undefined) mult *= Math.pow(1 + v, p.count);
        }
        return CONFIG.MAGNET_BASE * mult * (1 + (this.affixStats.magnetPct || 0));
    }
    getArmor() {
        return this._passiveSum('armor') + (this.affixStats.armor || 0);
    }
    getCritChance() {
        return Math.min(1, this._passiveSum('critChance') + (this.affixStats.critChance || 0));
    }
    /**
     * iter-14: dodge chance from the new Evasion passive. Soft-capped at 60%
     * so a player who stacks five copies still gets hit sometimes — full
     * immortality would break the late-game balance entirely.
     */
    getDodgeChance() {
        return Math.min(0.6, this._passiveSum('dodgeChance') + (this.affixStats.dodgeChance || 0));
    }
    /**
     * iter-14: percentage damage reduction (Bulwark). Multiplies *after*
     * armor subtraction, soft-capped at 60% for the same reason as dodge.
     */
    getDamageReduction() {
        // Armor is flat subtraction first; percentage affixes/passives then
        // multiply the remaining hit. The 60% cap prevents permanent immunity.
        return Math.min(
            0.6,
            this._passiveSum('damageReduction') + (this.affixStats.damageReductionPct || 0)
        );
    }

    gainExp(amount, game = null) {
        const eventMult = game?.run?.expEventMult || 1;
        this.exp += amount * this.getExpMult() * eventMult;
        const levelUps = [];
        while (this.exp >= this.expToNext) {
            this.exp -= this.expToNext;
            this.level++;
            this.expToNext = Math.floor(this.expToNext * BALANCE.EXP_GROWTH);
            this.recalculateStats();
            this.heal(20);
            levelUps.push(this.level);
        }
        return levelUps;
    }

    takeDamage(damage, game, opts = {}) {
        if (this.invincible || this.dead || game?.cheat?.isActive('invincible')) return;
        // iter-14: dodge fires *before* armor / damageReduction so a dodged
        // hit also doesn't burn an invincibility window — feels like the hit
        // missed entirely. We still emit a "Miss!" floater so the player
        // gets feedback that the passive triggered.
        const dodge = this.getDodgeChance();
        if (dodge > 0 && Math.random() < dodge) {
            game?.createFloatingText?.('Miss!', this.x, this.y - 30, '#88ffcc');
            return;
        }
        const afterArmor = Math.max(1, damage - this.getArmor());
        let taken = Math.max(1, afterArmor * (1 - this.getDamageReduction()));
        if (opts.projectile) {
            const ward = Math.min(
                BALANCE.PROJECTILE_REDUCTION_CAP,
                this.affixStats.projectileReductionPct || 0
            );
            taken *= 1 - ward;
        }
        if (this.hp / this.maxHp <= BALANCE.LOW_HP_THRESHOLD) {
            const lastStand = Math.min(
                BALANCE.LOW_HP_REDUCTION_CAP,
                this.affixStats.lowHpReductionPct || 0
            );
            taken *= 1 - lastStand;
        }
        const absorbed = Math.min(this.shield, taken);
        this.shield -= absorbed;
        this.hp -= taken - absorbed;
        this.invincible = true;
        this.invincibleTimer =
            CONFIG.INVINCIBILITY_TIME * (1 + (this.affixStats.invincibilityPct || 0));
        this.unhitTimer = 0;
        // Authoritative no-hit flag: once set, it stays set for the rest of
        // the run. Replaces the older `unhitTimer >= gameTime` proxy which
        // could misfire on fractional-second deaths.
        if (game?.run) game.run.tookAnyDamage = true;
        game?.onPlayerHurt?.(taken);
        if (this.hp <= 0) {
            if (this.revivesLeft > 0) {
                this.revivesLeft--;
                this.hp = this.maxHp * BALANCE.REVIVE_HP_PCT;
                this.shield = this.maxShield;
                this.invincibleTimer = BALANCE.REVIVE_INVINCIBILITY;
                game?.createFloatingText?.('REVIVE!', this.x, this.y - 42, '#ffe66d', {
                    crit: true
                });
                game?.createParticles?.(this.x, this.y, '#ffe66d', 24);
            } else {
                this.hp = 0;
                this.dead = true;
            }
        }
    }

    heal(amount) {
        const boosted = amount * (1 + (this.affixStats.healingPct || 0));
        this.hp = Math.min(this.hp + boosted, this.maxHp);
    }

    render(ctx) {
        // Don't make the player fully disappear during i-frames: strobe alpha.
        const strobe = this.invincible
            ? Math.floor(performance.now() / 60) % 2 === 0
                ? 0.4
                : 1
            : 1;
        ctx.save();
        ctx.globalAlpha = strobe;

        const grad = ctx.createRadialGradient(this.x, this.y, 0, this.x, this.y, this.size * 2.2);
        grad.addColorStop(0, 'rgba(100,200,255,0.35)');
        grad.addColorStop(1, 'rgba(100,200,255,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size * 2.2, 0, Math.PI * 2);
        ctx.fill();

        const art = getPlayerArt();
        if (art) {
            const h = this.size * 5;
            const w = h;
            ctx.fillStyle = 'rgba(5,12,18,.32)';
            ctx.beginPath();
            ctx.ellipse(
                this.x,
                this.y + this.size * 0.9,
                this.size * 1.15,
                this.size * 0.38,
                0,
                0,
                Math.PI * 2
            );
            ctx.fill();
            ctx.drawImage(art, this.x - w / 2, this.y - h * 0.56, w, h);
        } else {
            // Canvas fallback while the local portrait is decoding.
            ctx.save();
            ctx.translate(this.x, this.y);
            ctx.scale((this.size / 20) * 1.25, (this.size / 20) * 1.25);
            ctx.lineJoin = 'round';
            ctx.lineWidth = 1.8;
            ctx.strokeStyle = '#292335';
            const oval = (x, y, rx, ry, color) => {
                ctx.fillStyle = color;
                ctx.beginPath();
                ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
            };
            const shape = (points, color) => {
                ctx.fillStyle = color;
                ctx.beginPath();
                ctx.moveTo(...points[0]);
                for (const point of points.slice(1)) ctx.lineTo(...point);
                ctx.closePath();
                ctx.fill();
                ctx.stroke();
            };
            ctx.fillStyle = 'rgba(0,0,0,.28)';
            ctx.beginPath();
            ctx.ellipse(0, 18, 19, 6, 0, 0, Math.PI * 2);
            ctx.fill();
            shape(
                [
                    [-9, -1],
                    [-20, 12],
                    [-13, 11],
                    [-23, 17],
                    [-4, 13],
                    [7, 3]
                ],
                '#b73550'
            );
            oval(-5, 15, 5, 4, '#38334b');
            oval(7, 15, 5, 4, '#38334b');
            shape(
                [
                    [-10, -2],
                    [-15, 13],
                    [-3, 16],
                    [2, 9],
                    [8, 15],
                    [15, 12],
                    [9, -3]
                ],
                '#f2e5cf'
            );
            shape(
                [
                    [-9, 2],
                    [8, 2],
                    [10, 6],
                    [-11, 6]
                ],
                '#bd4050'
            );
            oval(-13, 4, 5, 7, '#f2e5cf');
            oval(13, 3, 5, 7, '#f2e5cf');
            oval(0, -11, 16, 15, '#312639');
            oval(0, -9, 11, 10, '#f5d6b7');
            shape(
                [
                    [-15, -13],
                    [-10, -22],
                    [2, -25],
                    [13, -18],
                    [15, -11],
                    [7, -15],
                    [2, -20],
                    [-6, -13]
                ],
                '#382b42'
            );
            oval(0, -25, 5, 5, '#382b42');
            shape(
                [
                    [-5, -23],
                    [5, -23],
                    [4, -20],
                    [-5, -20]
                ],
                '#e6b75c'
            );
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(-8, -9);
            ctx.lineTo(-3, -8);
            ctx.moveTo(3, -8);
            ctx.lineTo(8, -9);
            ctx.stroke();
            ctx.restore();
        }
        if (this.shield > 0) {
            ctx.strokeStyle = 'rgba(130,220,255,0.9)';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size + 5, 0, Math.PI * 2);
            ctx.stroke();
        }

        // Garlic aura ring
        const garlic = this.weapons.find((w) => w.id === 'garlic');
        if (garlic) {
            const range = garlic.getRange(this);
            const t = performance.now() / 400;
            ctx.strokeStyle = `rgba(160,255,160,${0.25 + Math.sin(t) * 0.08})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(this.x, this.y, range, 0, Math.PI * 2);
            ctx.stroke();
        }
        ctx.restore();
    }
}

// Kept for API compatibility (previously injected the Weapon class).
export function registerWeaponClass(_cls) {
    /* noop */
}

// ---------------------------------------------------------------------------
// Enemy
// ---------------------------------------------------------------------------
/**
 * 特殊小兵按玩家等级进化：5 级突击，8/11/14 级加入散射、锁足法阵和闪现。
 * 总体出现率随等级提高，具体机制按权重抽取；同一小兵最多获得一种额外机制。
 */
export const LATE_SKILL_TABLE = Object.freeze([
    Object.freeze({ id: 'dash', minLevel: 5, weight: 100 }),
    Object.freeze({ id: 'volley', minLevel: 8, weight: 45 }),
    Object.freeze({ id: 'snare', minLevel: 11, weight: 30 }),
    Object.freeze({ id: 'blink', minLevel: 14, weight: 20 })
]);

export function assignLateSkill(enemy, playerLevel, rng = Math.random) {
    const level = Math.max(1, Math.floor(Number(playerLevel) || 1));
    if (enemy.boss || level < LATE_SKILL_TABLE[0].minLevel) return null;
    const chance = Math.min(0.65, 0.18 + (level - 5) * 0.025);
    if (rng() >= chance) return null;

    const pool = LATE_SKILL_TABLE.filter((skill) => level >= skill.minLevel);
    const totalWeight = pool.reduce((sum, skill) => sum + skill.weight, 0);
    let roll = rng() * totalWeight;
    let selected = pool[0];
    for (const skill of pool) {
        roll -= skill.weight;
        if (roll < 0) {
            selected = skill;
            break;
        }
    }
    enemy.lateSkill = selected.id;
    enemy.skillTimer = 0.8 + rng() * 1.6;
    return enemy.lateSkill;
}

export class Enemy {
    constructor(x, y, type, hpMult, dmgMult) {
        this.x = x;
        this.y = y;
        this.type = type;
        this.size = type.size;
        this.maxHp = type.hp * hpMult;
        this.hp = this.maxHp;
        this.speed = type.speed;
        this.damage = type.damage * dmgMult;
        this.expValue = type.exp;
        this.color = type.color;
        this.id = type.id;
        this.boss = !!type.boss;
        this.flashTimer = 0;
        this.ability = type.ability;
        this.abilityTimer = 3;

        // Archetype state
        this.archetype = type.archetype || 'chaser';
        this.ranged = !!type.ranged;
        this.splitter = !!type.splitter;
        this.dasher = !!type.dasher;
        this.shielded = !!type.shielded;
        this.bomber = !!type.bomber;
        this.illusionist = !!type.illusionist;

        this.fireTimer = type.fireCooldown ? type.fireCooldown * (0.5 + Math.random() * 0.5) : 0;
        this.dashTimer = type.dashInterval ? type.dashInterval * (0.3 + Math.random() * 0.7) : 0;
        this.dashActive = 0;
        this.dashAngle = 0;
        this.shieldHp = type.shieldHp ? type.shieldHp * hpMult : 0;
        // Bomber fuse (armed only when close to player).
        this.fuseTimer = 0;
        this.fuseArmed = false;
        // Illusionist clone cooldown (jittered so the wave doesn't sync).
        this.cloneTimer = type.cloneCooldown ? type.cloneCooldown * (0.6 + Math.random() * 0.8) : 0;
        // Frost Nova slow. `slowTimer` > 0 scales movement by (1 - slowPct).
        this.slowTimer = 0;
        this.slowPct = 0;
        // Affix burn is a single refreshed state, never an unbounded stack list.
        this.burnTimer = 0;
        this.burnTick = 0;
        this.burnDps = 0;
        // Flag used to mark clone-spawned enemies so they don't re-clone.
        this.isClone = false;
        // Late-run mutation, assigned from the player's level at spawn time.
        this.lateSkill = null;
        this.skillTimer = 0;
        this.skillActive = 0;
        this.skillAngle = 0;
    }

    update(dt, game) {
        const dx = game.player.x - this.x;
        const dy = game.player.y - this.y;
        const d = Math.hypot(dx, dy);
        let vx = 0,
            vy = 0;
        const tx = d > 0.01 ? dx / d : 0;
        const ty = d > 0.01 ? dy / d : 0;

        // Decay slow timer.
        if (this.slowTimer > 0) this.slowTimer -= dt;
        const slowMult = this.slowTimer > 0 ? 1 - (this.slowPct || 0) : 1;

        // Burn ticks twice a second and reuses the normal damage/kill pipeline.
        if (this.burnTimer > 0 && this.burnDps > 0) {
            this.burnTimer = Math.max(0, this.burnTimer - dt);
            this.burnTick -= dt;
            if (this.burnTick <= 0) {
                this.burnTick += BALANCE.BURN_TICK;
                this.takeDamage(this.burnDps * BALANCE.BURN_TICK, game, { dot: 'burn' });
                if (this.hp <= 0) return;
            }
        }

        if (!this.boss && this.lateSkill && this._updateLateSkill(dt, game, d, tx, ty)) {
            if (this.flashTimer > 0) this.flashTimer -= dt;
            return;
        }

        // --- Bomber: chase normally until close, then fuse + detonate. ---
        if (this.bomber) {
            const fuseRange = this.type.fuseRange || 80;
            if (d < fuseRange) {
                this.fuseArmed = true;
            }
            if (this.fuseArmed) {
                this.fuseTimer += dt;
                const fuseTime = this.type.fuseTime || 1.4;
                if (!this.fuseWarned && this.fuseTimer >= fuseTime - BALANCE.TELEGRAPH_SECONDS) {
                    this.fuseWarned = true;
                    game.combat?.telegraph(
                        this.x,
                        this.y,
                        this.type.blastRadius || CONFIG.BOMBER_DEFAULT_RADIUS,
                        '#ff5533',
                        () => {},
                        BALANCE.TELEGRAPH_SECONDS
                    );
                }
                if (this.fuseTimer >= fuseTime) {
                    const br = this.type.blastRadius || 120;
                    const bd = (this.type.blastDamage || 40) * (game.enemyDmgMult || 1);
                    // Damage player if in range.
                    const pd = Math.hypot(game.player.x - this.x, game.player.y - this.y);
                    if (pd < br && !game.player.invincible) {
                        game.player.takeDamage(bd, game);
                        game.createFloatingText(
                            Math.round(bd),
                            game.player.x,
                            game.player.y - 28,
                            '#ff4433'
                        );
                    }
                    game.createParticles(this.x, this.y, '#ff8833', 24);
                    game.shake?.(0.25);
                    game.audio?.explosion?.();
                    this.hp = 0; // self-destruct
                    return;
                }
            }
            vx = tx * this.speed * slowMult;
            vy = ty * this.speed * slowMult;
            this.x += vx * dt;
            this.y += vy * dt;
            if (this.flashTimer > 0) this.flashTimer -= dt;
            return;
        }

        // --- Illusionist: chaser that periodically spawns 2 clones. -----
        if (this.illusionist && !this.isClone) {
            this.cloneTimer -= dt;
            if (this.cloneTimer <= 0 && game.enemies.length < CONFIG.MAX_ENEMIES) {
                this.cloneTimer = this.type.cloneCooldown || 5.5;
                const n = this.type.cloneCount || 2;
                for (let i = 0; i < n; i++) {
                    const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
                    const clone = new Enemy(
                        this.x + Math.cos(a) * 24,
                        this.y + Math.sin(a) * 24,
                        this.type,
                        this.maxHp / Math.max(1, this.type.hp),
                        (game.enemyDmgMult || 1) * 0.6
                    );
                    clone.isClone = true;
                    clone.hp = Math.max(8, this.type.hp * 0.4);
                    clone.maxHp = clone.hp;
                    // Keep the signature purple, but a touch paler so they read as illusions.
                    clone.color = '#e0b0ff';
                    game.enemies.push(clone);
                }
                game.createParticles(this.x, this.y, '#cc88ff', 12);
            }
        }

        if (this.ranged && this.type.keepDistance) {
            // Stay at preferred range: advance when far, retreat when close.
            const keep = this.type.keepDistance;
            const dir = d > keep + 30 ? 1 : d < keep - 30 ? -1 : 0;
            vx = tx * this.speed * dir * slowMult;
            vy = ty * this.speed * dir * slowMult;
            // Fire if in range and off cooldown.
            this.fireTimer -= dt;
            if (this.fireTimer <= 0 && d < this.type.firingRange) {
                const ang = Math.atan2(dy, dx);
                const pspeed = this.type.projectileSpeed || 220;
                // 第 4 波远程小兵三连射，第 8 波五连射，而非只加血量。
                const waveNumber = game.waveNumber ?? 1;
                const shotCount = waveNumber >= 8 ? 5 : waveNumber >= 4 ? 3 : 1;
                game.enemyProjectiles = game.enemyProjectiles || [];
                for (let i = 0; i < shotCount; i++) {
                    const spread = (i - (shotCount - 1) / 2) * 0.16;
                    game.enemyProjectiles.push(
                        new EnemyProjectile(
                            this.x,
                            this.y,
                            ang + spread,
                            pspeed,
                            this.type.projectileDamage * (game.enemyDmgMult || 1)
                        )
                    );
                }
                this.fireTimer = this.type.fireCooldown || 2;
                game.audio?.shoot?.();
            }
        } else if (this.dasher) {
            this.dashTimer -= dt;
            if (this.dashActive > 0) {
                this.dashActive -= dt;
                vx = Math.cos(this.dashAngle) * (this.type.dashSpeed || 300) * slowMult;
                vy = Math.sin(this.dashAngle) * (this.type.dashSpeed || 300) * slowMult;
            } else if (this.dashTimer <= 0) {
                this.dashAngle = Math.atan2(dy, dx);
                this.dashActive = this.type.dashDuration || 0.5;
                this.dashTimer = this.type.dashInterval || 3.5;
            } else {
                vx = tx * this.speed * slowMult;
                vy = ty * this.speed * slowMult;
            }
        } else {
            vx = tx * this.speed * slowMult;
            vy = ty * this.speed * slowMult;
        }

        this.x += vx * dt;
        this.y += vy * dt;

        if (this.flashTimer > 0) this.flashTimer -= dt;

        if (this.boss) {
            this.abilityTimer -= dt;
            if (this.abilityTimer <= 0) {
                this.abilityTimer =
                    this.ability === 'summon' ? 6 : this.ability === 'barrage' ? 3.5 : 4.5;
                game.onBossAbility?.(this);
            }
        }
    }

    _updateLateSkill(dt, game, d, tx, ty) {
        this.skillTimer -= dt;
        const moveMult = this.slowTimer > 0 ? 1 - (this.slowPct || 0) : 1;
        const lateWave = (game.waveNumber ?? 1) >= 8;

        if (this.lateSkill === 'dash') {
            if (this.skillActive > 0) {
                this.skillActive -= dt;
                const speed = lateWave ? 500 : 420;
                this.x += Math.cos(this.skillAngle) * speed * moveMult * dt;
                this.y += Math.sin(this.skillAngle) * speed * moveMult * dt;
                return true;
            }
            if (this.skillTimer <= 0 && d < 520) {
                this.skillAngle = Math.atan2(ty, tx);
                this.skillActive = 0.42;
                this.skillTimer = 3.2;
                game.createParticles?.(this.x, this.y, '#ffb347', 8);
            }
        } else if (this.lateSkill === 'volley') {
            if (this.skillTimer <= 0 && d < 560) {
                const count = lateWave ? 5 : 3;
                const angle = Math.atan2(ty, tx);
                game.enemyProjectiles = game.enemyProjectiles || [];
                for (let i = 0; i < count; i++) {
                    const spread = (i - (count - 1) / 2) * 0.2;
                    game.enemyProjectiles.push(
                        new EnemyProjectile(
                            this.x,
                            this.y,
                            angle + spread,
                            lateWave ? 280 : 240,
                            this.damage * 0.42
                        )
                    );
                }
                this.skillTimer = 3;
                game.createParticles?.(this.x, this.y, '#ff6644', 6);
                game.audio?.shoot?.();
            }
        } else if (this.lateSkill === 'snare') {
            if (this.skillTimer <= 0 && d < 640) {
                game.spawnEnemyHazard?.(game.player.x, game.player.y, {
                    radius: 95,
                    delay: 0.8,
                    duration: 4,
                    damage: this.damage * 0.32,
                    slowPct: 0.35,
                    color: '#b366ff'
                });
                this.skillTimer = 6.5;
            }
        } else if (this.lateSkill === 'blink' && this.skillTimer <= 0 && d > 180) {
            const away = Math.atan2(this.y - game.player.y, this.x - game.player.x);
            const angle = away + Math.PI / 2;
            const targetX = Math.max(
                this.size,
                Math.min(CONFIG.ARENA_WIDTH - this.size, game.player.x + Math.cos(angle) * 140)
            );
            const targetY = Math.max(
                this.size,
                Math.min(CONFIG.ARENA_HEIGHT - this.size, game.player.y + Math.sin(angle) * 140)
            );
            const teleport = () => {
                if (this.hp <= 0) return;
                game.createParticles?.(this.x, this.y, '#66ddff', 10);
                this.x = targetX;
                this.y = targetY;
                game.createParticles?.(this.x, this.y, '#e0b0ff', 10);
            };
            if (game.combat?.telegraph) {
                game.combat.telegraph(targetX, targetY, 52, '#66ddff', teleport, 0.55);
            } else {
                teleport();
            }
            this.skillTimer = 5.5;
        }
        return false;
    }

    takeDamage(damage, game = null, opts = {}) {
        const stats = game?.player?.affixStats || {};
        let dmg = damage * (this.boss ? 1 + (stats.bossDamagePct || 0) : 1);
        if (this.elite) dmg *= 1 + (stats.eliteDamagePct || 0);
        if (!opts.dot && game?.player) {
            const distance = Math.hypot(this.x - game.player.x, this.y - game.player.y);
            if (distance <= BALANCE.CLOSE_RANGE) dmg *= 1 + (stats.closeDamagePct || 0);
            const combo = Math.min(BALANCE.COMBO_DAMAGE_CAP, game.combat?.combo || 0);
            dmg *= 1 + combo * (stats.comboDamagePct || 0);
        }
        if (this.shielded && this.shieldHp > 0) {
            const reduction = this.type.damageReduction ?? 0.5;
            this.shieldHp -= dmg * reduction;
            dmg *= 1 - reduction;
            if (this.shieldHp <= 0) {
                this.shieldHp = 0;
                this.shielded = false;
            }
        }
        this.hp -= dmg;
        this.flashTimer = 0.08;
        game?.combat?.onDamage(this, dmg, opts);
        if (opts.dot || this.hp <= 0 || !game?.player) return;

        const execute = Math.min(BALANCE.EXECUTE_CAP, stats.executePct || 0);
        if (!this.boss && execute > 0 && this.hp / this.maxHp <= execute) {
            this.hp = 0;
            game.createFloatingText?.('EXECUTE', this.x, this.y - this.size - 18, '#ffe66d', {
                crit: true
            });
            return;
        }
        const slow = Math.min(BALANCE.SLOW_CAP, stats.slowPct || 0);
        if (slow > 0) {
            this.slowTimer = Math.max(this.slowTimer, BALANCE.SLOW_DURATION);
            this.slowPct = Math.max(this.slowPct, slow);
        }
        const burn = stats.burnPct || 0;
        if (burn > 0) {
            this.burnDps = Math.max(this.burnDps, (dmg * burn) / BALANCE.BURN_DURATION);
            this.burnTimer = BALANCE.BURN_DURATION;
            if (this.burnTick <= 0) this.burnTick = BALANCE.BURN_TICK;
        }
        const knockback = stats.knockback || 0;
        if (knockback > 0) {
            const dx = this.x - game.player.x;
            const dy = this.y - game.player.y;
            const distance = Math.hypot(dx, dy) || 1;
            const resistance = this.boss
                ? BALANCE.KNOCKBACK_BOSS_MULT
                : this.elite
                  ? BALANCE.KNOCKBACK_ELITE_MULT
                  : 1;
            this.x += (dx / distance) * knockback * resistance;
            this.y += (dy / distance) * knockback * resistance;
        }
    }

    renderLateSkillMarker(ctx) {
        if (!this.lateSkill) return;
        const colors = {
            dash: '#ffb347',
            volley: '#ff6644',
            snare: '#c783ff',
            blink: '#66ddff'
        };
        ctx.save();
        ctx.strokeStyle = colors[this.lateSkill] || '#ffffff';
        ctx.lineWidth = 2;
        ctx.setLineDash?.([5, 4]);
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size + 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
    }

    render(ctx) {
        ctx.save();
        const art = getEnemyArt(this.id);
        if (art) {
            const side = this.size * (this.boss ? 3.3 : 3.8);
            ctx.fillStyle = 'rgba(5,10,18,.28)';
            ctx.beginPath();
            ctx.ellipse(
                this.x,
                this.y + this.size * 0.72,
                this.size * 0.9,
                this.size * 0.3,
                0,
                0,
                Math.PI * 2
            );
            ctx.fill();
            ctx.globalAlpha = this.type?.ghost ? 0.88 : 1;
            if (this.flashTimer > 0) ctx.filter = 'brightness(2.4) saturate(.4)';
            ctx.drawImage(art, this.x - side / 2, this.y - side / 2, side, side);
            ctx.filter = 'none';
            ctx.globalAlpha = 1;
        } else {
            // Slowed foes get a cold cast.
            if (this.flashTimer > 0) {
                ctx.fillStyle = '#ffffff';
            } else if (this.slowTimer > 0) {
                ctx.fillStyle = '#88ccff';
            } else if (this.burnTimer > 0) {
                ctx.fillStyle = '#ff8a4c';
            } else if (this.bomber && this.fuseArmed) {
                // Blink red while the fuse is burning.
                const blink = Math.floor(performance.now() / 120) % 2 === 0;
                ctx.fillStyle = blink ? '#ffffff' : this.color;
            } else {
                ctx.fillStyle = this.color;
            }
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
            ctx.fill();
            if (!this.boss) {
                ctx.strokeStyle = '#17232e';
                ctx.lineWidth = 2;
                ctx.stroke();
            }

            ctx.fillStyle = 'rgba(255,255,255,0.25)';
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size * 0.5, 0, Math.PI * 2);
            ctx.fill();

            if (!this.boss) {
                ctx.fillStyle = '#1c2733';
                for (const side of [-1, 1]) {
                    ctx.beginPath();
                    ctx.ellipse(
                        this.x + side * this.size * 0.3,
                        this.y,
                        this.size * 0.12,
                        this.size * 0.2,
                        0,
                        0,
                        Math.PI * 2
                    );
                    ctx.fill();
                }
            }
        }

        // Shield ring
        if (this.shielded && this.shieldHp > 0) {
            ctx.strokeStyle = 'rgba(160,200,255,0.6)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size + 4, 0, Math.PI * 2);
            ctx.stroke();
        }

        this.renderLateSkillMarker(ctx);

        // HP bar
        const pct = Math.max(0, this.hp / this.maxHp);
        const w = this.boss ? 80 : 30;
        ctx.fillStyle = '#222';
        ctx.fillRect(this.x - w / 2, this.y - this.size - 10, w, 4);
        ctx.fillStyle = pct > 0.5 ? '#44ff44' : pct > 0.25 ? '#ffaa33' : '#ff4444';
        ctx.fillRect(this.x - w / 2, this.y - this.size - 10, w * pct, 4);

        if (this.boss) {
            // iter-14: IceQueen wears a frosty cyan halo + a faint inner ring
            // so she reads as "the ice variant" at a glance even from across
            // the arena. Other bosses keep the original magenta crown.
            if (this.type?.iceQueen) {
                ctx.strokeStyle = 'rgba(170,220,255,0.85)';
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.arc(this.x, this.y, this.size + 4, 0, Math.PI * 2);
                ctx.stroke();
                ctx.strokeStyle = 'rgba(220,240,255,0.45)';
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.arc(this.x, this.y, this.size + 10, 0, Math.PI * 2);
                ctx.stroke();
            } else {
                ctx.strokeStyle = '#ff33aa';
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.arc(this.x, this.y, this.size + 4, 0, Math.PI * 2);
                ctx.stroke();
            }
        }
        ctx.restore();
    }
}

// ---------------------------------------------------------------------------
// EnemyHazard: telegraphed ground zone used by late-run snare casters.
// ---------------------------------------------------------------------------
export class EnemyHazard {
    constructor(x, y, opts = {}) {
        this.x = x;
        this.y = y;
        this.radius = opts.radius || 90;
        this.delay = opts.delay ?? 0.8;
        this.maxDelay = Math.max(0.001, this.delay);
        this.duration = opts.duration || 3.5;
        this.damage = opts.damage || 8;
        this.slowPct = opts.slowPct || 0.3;
        this.color = opts.color || '#b366ff';
        this.tickTimer = 0;
        this.shouldRemove = false;
    }

    update(dt, game) {
        if (this.delay > 0) {
            this.delay -= dt;
            return;
        }
        this.duration -= dt;
        this.tickTimer -= dt;
        if (this.duration <= 0) {
            this.shouldRemove = true;
            return;
        }
        const p = game.player;
        if (!p || p.dead) return;
        if (Math.hypot(p.x - this.x, p.y - this.y) > this.radius + p.size * 0.25) return;
        p.snareTimer = Math.max(p.snareTimer || 0, 0.25);
        p.snarePct = Math.max(p.snarePct || 0, this.slowPct);
        if (this.tickTimer <= 0) {
            this.tickTimer = 0.65;
            if (!p.invincible) {
                p.takeDamage(this.damage, game, { hazard: true });
                game.createFloatingText?.(Math.round(this.damage), p.x, p.y - 34, '#d99aff');
            }
        }
    }

    render(ctx) {
        const warning = this.delay > 0;
        const progress = warning ? 1 - this.delay / this.maxDelay : 1;
        ctx.save();
        ctx.globalAlpha = warning ? 0.2 + progress * 0.35 : 0.3;
        ctx.fillStyle = this.color;
        ctx.strokeStyle = warning ? '#ffffff' : this.color;
        ctx.lineWidth = warning ? 3 : 2;
        ctx.beginPath();
        ctx.arc(
            this.x,
            this.y,
            this.radius * (warning ? 0.85 + progress * 0.15 : 1),
            0,
            Math.PI * 2
        );
        ctx.fill();
        ctx.stroke();
        if (!warning) {
            ctx.globalAlpha = 0.65;
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.radius * 0.72, 0, Math.PI * 2);
            ctx.stroke();
        }
        ctx.restore();
    }
}

// ---------------------------------------------------------------------------
// EnemyProjectile (fired by ranged archetypes). Simple straight-line shot.
// ---------------------------------------------------------------------------
export class EnemyProjectile {
    constructor(x, y, angle, speed, damage) {
        this.x = x;
        this.y = y;
        this.vx = Math.cos(angle) * speed;
        this.vy = Math.sin(angle) * speed;
        this.damage = damage;
        this.life = 3;
        this.size = 6;
        this.shouldRemove = false;
    }
    update(dt, game) {
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.life -= dt;
        if (this.life <= 0) {
            this.shouldRemove = true;
            return;
        }
        const p = game.player;
        const d = Math.hypot(this.x - p.x, this.y - p.y);
        if (d < p.size + this.size) {
            if (!p.invincible) {
                p.takeDamage(this.damage, game, { projectile: true });
                game.createFloatingText(Math.round(this.damage), p.x, p.y - 30, '#ff6644');
            }
            this.shouldRemove = true;
        }
    }
    render(ctx) {
        ctx.save();
        ctx.fillStyle = '#ff44aa';
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size * 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}

// ---------------------------------------------------------------------------
// Projectile
// ---------------------------------------------------------------------------
export class Projectile {
    constructor(x, y, angle, def, damage, level, player) {
        this.x = x;
        this.y = y;
        this.startX = x;
        this.startY = y;
        this.angle = angle;
        this.def = def;
        this.damage = damage;
        this.level = level;
        this.size = 8;
        this.speed = (def.speed || 300) * (1 + (player?.affixStats?.projectileSpeedPct || 0));
        this.piercing = !!def.piercing || (player?.affixStats?.pierce || 0) > 0;
        this.pierceLeft = Math.max(0, Math.floor(player?.affixStats?.pierce || 0));
        this.ricochet = Math.max(0, Math.floor(player?.affixStats?.ricochet || 0));
        this.critDamage = 2 + (player?.affixStats?.critDamage || 0);
        this.quality = def.quality || 'common';
        this.homing = !!def.homing;
        this.arc = !!def.arc;
        this.boomerang = !!def.boomerang;
        this.explode = !!def.explode;
        this.explodeRadius = def.explodeRadius || 60;
        this.vx = Math.cos(angle) * this.speed;
        this.vy = Math.sin(angle) * this.speed;
        this.life = 4; // seconds
        this.hitEnemies = new Set();
        this.shouldRemove = false;
        this.travelDist = 0;
        this.maxDist = (def.baseRange || 300) * (player ? player.getAreaMult() : 1);
        this.id = def.id;
        this.trailTimer = 0;
        this.trailOpts = { size: 3, life: 0.35, decay: 3, speed: 0, friction: 1 };
    }

    update(dt, game) {
        if (this.homing && this.hitEnemies.size === 0) {
            const target = game.spatial.findNearestEnemy(this.x, this.y, 9999);
            if (target) {
                const ta = Math.atan2(target.y - this.y, target.x - this.x);
                let diff = ta - this.angle;
                while (diff > Math.PI) diff -= Math.PI * 2;
                while (diff < -Math.PI) diff += Math.PI * 2;
                this.angle += diff * Math.min(1, 6 * dt);
                this.vx = Math.cos(this.angle) * this.speed;
                this.vy = Math.sin(this.angle) * this.speed;
            }
        }

        if (this.arc) {
            this.vy += 420 * dt; // gravity
        }

        if (this.boomerang) {
            const d = Math.hypot(this.x - this.startX, this.y - this.startY);
            if (d > this.maxDist * 0.5) {
                const ra = Math.atan2(game.player.y - this.y, game.player.x - this.x);
                this.vx = Math.cos(ra) * this.speed;
                this.vy = Math.sin(ra) * this.speed;
            }
        }

        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.trailTimer -= dt;
        if (this.trailTimer <= 0 && game.pools?.particle) {
            this.trailTimer = BALANCE.TRAIL_INTERVAL;
            game.particles.push(
                game.pools.particle.acquire(
                    this.x,
                    this.y,
                    this.def.color || '#ffe8a3',
                    this.trailOpts
                )
            );
        }
        this.travelDist += Math.hypot(this.vx, this.vy) * dt;
        this.life -= dt;

        if (this.travelDist > this.maxDist || this.life <= 0) {
            this._onEnd(game);
            this.shouldRemove = true;
        }

        if (this.boomerang) {
            const dp = Math.hypot(this.x - game.player.x, this.y - game.player.y);
            if (dp < 24 && this.travelDist > 60) {
                this._onEnd(game);
                this.shouldRemove = true;
            }
        }
    }

    _onEnd(game) {
        if (this.explode) {
            game.audio.explosion();
            // iter-16 perf: probe the spatial hash for the blast cells. The
            // explodeRadius is bounded (config BOMBER_DEFAULT_RADIUS = 120),
            // so only a handful of cells are visited even on very dense waves.
            const cands = game?.spatial
                ? game.spatial.queryRect(this.x, this.y, this.explodeRadius)
                : game.enemies;
            for (const enemy of cands) {
                const d = Math.hypot(enemy.x - this.x, enemy.y - this.y);
                if (d < this.explodeRadius)
                    enemy.takeDamage(this.damage * 0.6, game, { quality: this.quality });
            }
            game.createParticles(this.x, this.y, '#ff8800', 20);
            game.shake(0.15);
        }
    }

    render(ctx) {
        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.rotate(this.angle);
        switch (this.id) {
            case 'knife':
                ctx.fillStyle = '#e0e6ee';
                ctx.fillRect(-12, -2, 24, 4);
                break;
            case 'magic_wand':
                ctx.fillStyle = '#aa66ff';
                ctx.beginPath();
                ctx.arc(0, 0, 7, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = 'rgba(255,255,255,0.6)';
                ctx.beginPath();
                ctx.arc(-2, -2, 2.2, 0, Math.PI * 2);
                ctx.fill();
                break;
            case 'axe':
                ctx.fillStyle = '#b0b5b8';
                ctx.beginPath();
                ctx.arc(0, 0, 10, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = '#555';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(0, 0, 10, 0, Math.PI * 2);
                ctx.stroke();
                break;
            case 'cross':
                ctx.fillStyle = '#fff3a0';
                ctx.fillRect(-10, -3, 20, 6);
                ctx.fillRect(-3, -10, 6, 20);
                break;
            case 'fire_wand':
                ctx.fillStyle = '#ff6600';
                ctx.beginPath();
                ctx.arc(0, 0, 9, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#ffcc00';
                ctx.beginPath();
                ctx.arc(0, 0, 5, 0, Math.PI * 2);
                ctx.fill();
                break;
            default:
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                ctx.arc(0, 0, 5, 0, Math.PI * 2);
                ctx.fill();
        }
        ctx.restore();
    }
}

// ---------------------------------------------------------------------------
// OrbitShard: circles the hero and deals damage on contact. Managed by the
// Orbit weapon, which owns a set of shards and updates them each tick.
// ---------------------------------------------------------------------------
export class OrbitShard {
    constructor(weapon, index, total, radius, damage) {
        this.weapon = weapon;
        this.index = index;
        this.total = total;
        this.radius = radius;
        this.damage = damage;
        this.angle = (index / total) * Math.PI * 2;
        this.hitTimers = new Map(); // enemy -> cooldown
        this.x = 0;
        this.y = 0;
    }
    update(dt, player, game) {
        this.angle += dt * 2.4; // rad/sec
        this.x = player.x + Math.cos(this.angle) * this.radius;
        this.y = player.y + Math.sin(this.angle) * this.radius;
        // Tick cooldowns down.
        for (const [enemy, t] of this.hitTimers) {
            const nt = t - dt;
            if (nt <= 0) this.hitTimers.delete(enemy);
            else this.hitTimers.set(enemy, nt);
        }
        // Broad-phase via spatial hash. The query radius adapts to whatever
        // the largest enemy in the bucket might be (boss is 64) plus the
        // shard's own visual radius — no more fixed 40 px that misses bosses.
        const SHARD_HIT = 10; // matches shard core in render()
        const queryR = SHARD_HIT + 64; // 64 = largest enemy.size in data.js
        for (const e of game.spatial.queryRect(this.x, this.y, queryR)) {
            if (this.hitTimers.has(e)) continue;
            const d = Math.hypot(e.x - this.x, e.y - this.y);
            if (d < (e.size || 12) + SHARD_HIT) {
                e.takeDamage(this.damage, game, {
                    weapon: this.weapon,
                    quality: this.weapon.def.quality
                });
                this.hitTimers.set(e, 0.5);
                game.createFloatingText(Math.round(this.damage), e.x, e.y - 18, '#ffffcc');
            }
        }
    }
    render(ctx) {
        ctx.save();
        const g = ctx.createRadialGradient(this.x, this.y, 0, this.x, this.y, 14);
        g.addColorStop(0, 'rgba(255,240,180,0.85)');
        g.addColorStop(1, 'rgba(255,240,180,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(this.x, this.y, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff1a8';
        ctx.beginPath();
        ctx.arc(this.x, this.y, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}
// ---------------------------------------------------------------------------
// Mine: dropped at the hero's location, arms during `fuse` then detonates.
// ---------------------------------------------------------------------------
export class Mine {
    constructor(x, y, radius, damage, fuse) {
        this.x = x;
        this.y = y;
        this.radius = radius;
        this.damage = damage;
        this.fuse = fuse;
        this.maxFuse = fuse;
        this.shouldRemove = false;
    }
    update(dt, game) {
        this.fuse -= dt;
        if (this.fuse <= 0) {
            // iter-16 perf: spatial probe instead of game.enemies walk.
            // A radius mine fired in a tundra cluster used to hypot()-test
            // every enemy alive — now we only test the cells overlapping
            // the blast radius.
            const cands = game?.spatial
                ? game.spatial.queryRect(this.x, this.y, this.radius)
                : game.enemies;
            for (const enemy of cands) {
                const d = Math.hypot(enemy.x - this.x, enemy.y - this.y);
                if (d < this.radius) {
                    enemy.takeDamage(this.damage, game, { quality: 'rare' });
                    game.createFloatingText(
                        Math.round(this.damage),
                        enemy.x,
                        enemy.y - 20,
                        '#ff9944'
                    );
                }
            }
            game.createParticles(this.x, this.y, '#ff8833', 20);
            game.shake(0.25);
            game.audio?.explosion?.();
            this.shouldRemove = true;
        }
    }
    render(ctx) {
        if (this.fuse <= BALANCE.TELEGRAPH_SECONDS) {
            ctx.save();
            ctx.globalAlpha = 0.3 + (1 - this.fuse / BALANCE.TELEGRAPH_SECONDS) * 0.35;
            ctx.fillStyle = '#ff9f43';
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
        }
        const armed = this.fuse < this.maxFuse * 0.5;
        const pulse = armed ? 0.5 + Math.sin(performance.now() / 60) * 0.5 : 0.3;
        ctx.save();
        ctx.fillStyle = `rgba(255,80,80,${0.25 + pulse * 0.35})`;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = armed ? '#ff4444' : '#aa4444';
        ctx.beginPath();
        ctx.arc(this.x, this.y, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
    }
}

// ---------------------------------------------------------------------------
// Exp Orb
// ---------------------------------------------------------------------------
export class ExpOrb {
    constructor(x, y, value, lifetime = CONFIG.EXP_ORB_LIFETIME) {
        this.x = x;
        this.y = y;
        this.value = value;
        this.size = 4 + Math.log(value + 1) * 1.5;
        this.shouldRemove = false;
        this.magnetSpeed = 0;
        this.life = lifetime;
    }

    update(dt, game) {
        this.life -= dt;
        if (this.life <= 0) {
            this.shouldRemove = true;
            return;
        }
        const p = game.player;
        const dx = p.x - this.x;
        const dy = p.y - this.y;
        const d = Math.hypot(dx, dy);
        const mag = p.getMagnetRange();

        if (d < CONFIG.PICKUP_DISTANCE) {
            p.gainExp(this.value, game);
            const expHeal = p.affixStats?.expHealPct || 0;
            if (expHeal > 0) p.heal(p.maxHp * expHeal);
            game.createFloatingText(`+${this.value}XP`, p.x, p.y - 40, '#66bbff');
            game.audio.pickup();
            if (game.run) game.run.orbsCollected = (game.run.orbsCollected || 0) + 1;
            this.shouldRemove = true;
            return;
        }
        if (d < mag) {
            this.magnetSpeed = Math.min(this.magnetSpeed + 600 * dt, 560);
            this.x += (dx / d) * this.magnetSpeed * dt;
            this.y += (dy / d) * this.magnetSpeed * dt;
        }
    }

    render(ctx) {
        const a = this.life < 2 ? Math.max(0, this.life / 2) : 1;
        const s = this.size;
        ctx.save();
        ctx.globalAlpha = a;

        // 经验使用菱形水晶，不再和圆形小兵共用轮廓。
        const glow = ctx.createRadialGradient(this.x, this.y, 0, this.x, this.y, s * 2.5);
        glow.addColorStop(0, 'rgba(80,225,255,0.65)');
        glow.addColorStop(1, 'rgba(80,225,255,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(this.x, this.y, s * 2.5, 0, Math.PI * 2);
        ctx.fill();

        const crystal = ctx.createLinearGradient(this.x - s, this.y - s, this.x + s, this.y + s);
        crystal.addColorStop(0, '#d9fbff');
        crystal.addColorStop(0.45, '#55d9ff');
        crystal.addColorStop(1, '#1687c8');
        ctx.fillStyle = crystal;
        ctx.strokeStyle = '#12364f';
        ctx.lineWidth = 1.6;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(this.x, this.y - s * 1.35);
        ctx.lineTo(this.x + s * 0.9, this.y);
        ctx.lineTo(this.x, this.y + s * 1.35);
        ctx.lineTo(this.x - s * 0.9, this.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // 白色内芯和右上角星芒，在低分辨率手机屏上也保持醒目。
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(this.x, this.y - s * 0.55);
        ctx.lineTo(this.x + s * 0.3, this.y);
        ctx.lineTo(this.x, this.y + s * 0.55);
        ctx.lineTo(this.x - s * 0.3, this.y);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#e8ffff';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(this.x + s * 0.75, this.y - s * 1.25);
        ctx.lineTo(this.x + s * 1.25, this.y - s * 1.25);
        ctx.moveTo(this.x + s, this.y - s * 1.5);
        ctx.lineTo(this.x + s, this.y - s);
        ctx.stroke();
        ctx.restore();
    }
}

// ---------------------------------------------------------------------------
// Particle / FloatingText
// ---------------------------------------------------------------------------
export class Particle {
    constructor(x, y, color, opts = {}) {
        this.x = x;
        this.y = y;
        this.color = color;
        this.size = opts.size ?? Math.random() * 4 + 2;
        this.life = opts.life ?? 1;
        this.decay = opts.decay ?? Math.random() * 1.5 + 1;
        const a = opts.angle ?? Math.random() * Math.PI * 2;
        const s = opts.speed ?? Math.random() * 180 + 60;
        this.vx = Math.cos(a) * s;
        this.vy = Math.sin(a) * s;
        this.friction = opts.friction ?? 0.2;
    }
    update(dt) {
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.vx *= Math.pow(this.friction, dt);
        this.vy *= Math.pow(this.friction, dt);
        this.life -= this.decay * dt;
        this.size *= Math.pow(0.3, dt);
    }
    render(ctx) {
        if (this.life <= 0) return;
        ctx.globalAlpha = Math.max(0, this.life);
        ctx.fillStyle = this.color;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
    }
}

export class FloatingText {
    constructor(text, x, y, color, opts = {}) {
        this.text = typeof text === 'number' ? formatNumber(text) : text;
        this.x = x;
        this.y = y;
        this.color = color;
        this.life = opts.life ?? 1;
        this.vy = opts.vy ?? -60;
        this.vx = opts.vx ?? 0;
        this.gravity = opts.gravity ?? 0;
        this.size = opts.size ?? 16;
        this.weight = opts.weight ?? 'bold';
        this.crit = !!opts.crit;
        this.legendary = !!opts.legendary;
        this.age = 0;
    }
    update(dt) {
        this.age += dt;
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.vy += this.gravity * dt;
        this.life -= 1.2 * dt;
    }
    render(ctx) {
        if (this.life <= 0) return;
        ctx.save();
        ctx.globalAlpha = Math.max(0, this.life);
        ctx.fillStyle = this.legendary ? '#ff4f64' : this.color;
        const base = this.legendary ? this.size * 1.8 : this.crit ? this.size * 1.6 : this.size;
        const entrance = Math.min(1, this.age / BALANCE.FLOAT_SCALE_SECONDS);
        const scale = 0.55 + entrance * 0.6 - Math.max(0, entrance - 0.8) * 0.5;
        ctx.translate(this.x, this.y);
        if (this.crit) ctx.rotate(-0.1);
        ctx.scale(scale, scale);
        ctx.font = `${this.crit ? 'italic ' : ''}${this.weight} ${base}px ui-rounded, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        if (this.crit || this.legendary) {
            ctx.strokeStyle = '#3b2342';
            ctx.lineWidth = 4;
            ctx.strokeText(this.text, 0, 0);
        }
        ctx.fillText(this.text, 0, 0);
        ctx.restore();
    }
}

// Helper: look up an enemy definition by id string.
export function findEnemyDef(id) {
    for (const def of Object.values(ENEMIES)) {
        if (def.id === id) return def;
    }
    return null;
}
