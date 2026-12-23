/**
 * @module data
 * @description Pure-data catalogue: weapons, passives, enemies, bosses, wave
 * director timeline, achievement definitions and unlock map. Behaviour lives
 * elsewhere (`weapons.js`, `entities.js`, `achievements.js`); this module is
 * intentionally side-effect free so it can be diffed during balancing.
 *
 * Dependencies: none.
 *
 * Exports:
 *   - {Record<string, WeaponDef>} WEAPONS
 *   - {Record<string, PassiveDef>} PASSIVES
 *   - {Record<string, EnemyDef>} ENEMIES
 *   - {Record<string, BossDef>} BOSSES
 *   - {WaveDef[]} WAVES
 *   - {AchievementDef[]} ACHIEVEMENTS
 *   - {Record<string, UnlockDef>} UNLOCKS
 */

// ---------------------------------------------------------------------------
// Weapons
// Level scaling is uniform: damage +20% per level, cooldown ×0.92, range +10%.
// Level 5 triggers a weapon's "evolution" flag (see weapons.js).
// ---------------------------------------------------------------------------
export const WEAPONS = {
    WHIP: {
        id: 'whip',
        name: '鞭子',
        icon: 'whip',
        description: '360° 环绕全身的鞭击，持续自动挥舞。进化：伤害范围提升。',
        baseDamage: 20,
        baseCooldown: 1.0,
        baseRange: 110,
        projectileCount: 1,
        piercing: false,
        type: 'melee',
        evolveLevel: 5,
        evolveName: '血色横扫'
    },
    MAGIC_WAND: {
        id: 'magic_wand',
        name: '魔法杖',
        icon: 'wand',
        description: '自动追踪最近敌人的魔弹。进化：三重齐射。',
        baseDamage: 15,
        baseCooldown: 1.2,
        baseRange: 320,
        projectileCount: 1,
        piercing: false,
        type: 'projectile',
        speed: 420,
        homing: true,
        evolveLevel: 5,
        evolveName: '追猎风暴'
    },
    KNIFE: {
        id: 'knife',
        name: '飞刀',
        icon: 'knife',
        description: '向前掷出穿透飞刀。进化：五刀扇形散射。',
        baseDamage: 12,
        baseCooldown: 0.4,
        baseRange: 420,
        projectileCount: 1,
        piercing: true,
        type: 'projectile',
        speed: 620,
        evolveLevel: 5,
        evolveName: '刀扇',
        // iter-14 evolution micro-tweak: the fan also gets a flat +10% crit
        // chance on top of the player's current critChance roll. Picked up
        // by Weapon._rollCrit when the weapon `isEvolved()`.
        evolveBonusCrit: 0.1
    },
    ORBIT: {
        id: 'orbit',
        name: '环绕法球',
        icon: 'orbit',
        description: '碎片环绕角色旋转。进化：双环旋转。',
        baseDamage: 16,
        baseCooldown: 0.4, // used as "tick" for damage re-hit window
        baseRange: 120, // orbit radius
        projectileCount: 2,
        piercing: true,
        type: 'orbit',
        evolveLevel: 5,
        evolveName: '双生光环',
        // iter-14: evolved Twin Halo also boosts shard damage by +10%.
        evolveDamageMult: 1.1
    },
    LIGHTNING: {
        id: 'lightning',
        name: '闪电',
        icon: 'lightning',
        description: '劈击随机敌人，3 级起连锁。进化：雷暴。',
        baseDamage: 35,
        baseCooldown: 3.0,
        baseRange: 420,
        piercing: true,
        type: 'instant',
        chain: true,
        chainCount: 3,
        evolveLevel: 5,
        evolveName: '雷霆召唤',
        // iter-14: evolved Thunder Call rolls a +15% crit on the strikes.
        evolveBonusCrit: 0.15
    },
    MINE: {
        id: 'mine',
        name: '地雷',
        icon: 'mine',
        description: '布置地雷，延时引爆。进化：双重地雷。',
        baseDamage: 45,
        baseCooldown: 2.2,
        baseRange: 100, // explosion radius
        projectileCount: 1,
        piercing: true,
        type: 'mine',
        fuse: 1.2,
        evolveLevel: 5,
        evolveName: '集束地雷'
    },
    GARLIC: {
        id: 'garlic',
        name: '大蒜',
        icon: 'garlic',
        description: '在角色周围形成伤害光环。',
        baseDamage: 5,
        baseCooldown: 0.2,
        baseRange: 110,
        piercing: true,
        type: 'aura',
        continuous: true
    },
    // --- v2.4 additions ---------------------------------------------------
    FROST_NOVA: {
        id: 'frost_nova',
        name: '冰霜新星',
        icon: 'frost',
        description: '冰环扩散并减速命中的敌人。进化：双重冰环。',
        baseDamage: 28,
        baseCooldown: 3.2,
        baseRange: 200, // blast radius
        projectileCount: 1,
        piercing: true,
        type: 'nova',
        slowPct: 0.5,
        slowDuration: 1.2,
        evolveLevel: 5,
        evolveName: '冰川倾泻'
    },
    SOUL_DRAIN: {
        id: 'soul_drain',
        name: '灵魂汲取',
        icon: 'soul',
        description: '光束连接最近敌人并持续回血。进化：双重汲取。',
        baseDamage: 8,
        baseCooldown: 0.25, // tick rate
        baseRange: 260,
        projectileCount: 1,
        piercing: true,
        type: 'drain',
        lifestealPct: 0.25,
        evolveLevel: 5,
        evolveName: '吸血和弦'
    },
    BOOMERANG: {
        id: 'boomerang',
        name: '回旋镖',
        icon: 'boomerang',
        description: '向前飞出后回旋到角色手中。进化：双重回旋。',
        baseDamage: 18,
        baseCooldown: 1.1,
        baseRange: 340,
        projectileCount: 1,
        piercing: true,
        type: 'projectile',
        speed: 380,
        boomerang: true,
        evolveLevel: 5,
        evolveName: '双弧回旋',
        // iter-14: Twin Arc fires 5% faster than its base cooldown formula.
        evolveCooldownMult: 0.95
    },
    // --- iter-20: Konami Code unlock --------------------------------------
    // Hidden weapon awarded on the first time the player enters the Konami
    // Code on the main menu. Behaves like a fast piercing projectile (a nod
    // to retro shoot-'em-ups). Not part of the regular drop pool — only
    // available as a starter once UNLOCKS.konami_code is earned.
    RETRO_BLASTER: {
        id: 'retro_blaster',
        name: '复古射线枪',
        icon: 'blaster',
        description: '8 位街机光束，向前穿透齐射。进化：三束射线。',
        baseDamage: 14,
        baseCooldown: 0.5,
        baseRange: 480,
        projectileCount: 2,
        piercing: true,
        type: 'projectile',
        speed: 700,
        evolveLevel: 5,
        evolveName: '像素风暴'
    }
};

// Personal-edition card rarity and evolution synergies. Keeping these beside
// the catalogue lets cheat/upgrade systems reason about data.js definitions
// without duplicating weapon ids in their own balance tables.
Object.assign(WEAPONS.WHIP, { quality: 'common', requiredPassives: ['might'] });
Object.assign(WEAPONS.MAGIC_WAND, { quality: 'rare', requiredPassives: ['area'] });
Object.assign(WEAPONS.KNIFE, { quality: 'common', requiredPassives: ['cooldown'] });
Object.assign(WEAPONS.ORBIT, { quality: 'epic', requiredPassives: ['area', 'might'] });
Object.assign(WEAPONS.LIGHTNING, { quality: 'legendary', requiredPassives: ['cooldown'] });
Object.assign(WEAPONS.MINE, { quality: 'rare', requiredPassives: ['area'] });
Object.assign(WEAPONS.GARLIC, { quality: 'common', requiredPassives: ['max_hp'] });
Object.assign(WEAPONS.FROST_NOVA, { quality: 'epic', requiredPassives: ['cooldown'] });
Object.assign(WEAPONS.SOUL_DRAIN, { quality: 'mythic', requiredPassives: ['max_hp', 'might'] });
Object.assign(WEAPONS.BOOMERANG, { quality: 'rare', requiredPassives: ['movespeed'] });
Object.assign(WEAPONS.RETRO_BLASTER, { quality: 'mythic', requiredPassives: ['might'] });

// ---------------------------------------------------------------------------
// Passives (stackable up to CONFIG.PASSIVE_MAX_STACK)
// ---------------------------------------------------------------------------
export const PASSIVES = {
    MAX_HP: {
        id: 'max_hp',
        name: '活力',
        icon: 'heart',
        description: '最大生命 +20%',
        effect: { maxHpMult: 0.2 }
    },
    RECOVERY: {
        id: 'recovery',
        name: '恢复',
        icon: 'heart',
        description: '每秒回血 +0.5',
        effect: { hpRegen: 0.5 }
    },
    ARMOR: {
        id: 'armor',
        name: '护甲',
        icon: 'armor',
        description: '受到伤害 -1',
        effect: { armor: 1 }
    },
    MOVESPEED: {
        id: 'movespeed',
        name: '迅捷',
        icon: 'boots',
        description: '移动速度 +10%',
        effect: { speedMult: 0.1 }
    },
    MIGHT: {
        id: 'might',
        name: '力量',
        icon: 'might',
        description: '伤害 +10%',
        effect: { damageMult: 0.1 }
    },
    AREA: {
        id: 'area',
        name: '范围',
        icon: 'orbit',
        description: '武器范围 +10%',
        effect: { areaMult: 0.1 }
    },
    COOLDOWN: {
        id: 'cooldown',
        name: '冷却',
        icon: 'wand',
        description: '攻击速度 +8%',
        effect: { cooldownMult: -0.08 }
    },
    MAGNET: {
        id: 'magnet',
        name: '磁石',
        icon: 'crystal',
        description: '拾取范围 +25%',
        effect: { magnetMult: 0.25 }
    },
    GROWTH: {
        id: 'growth',
        name: '成长',
        icon: 'crystal',
        description: '经验获取 +10%',
        effect: { expMult: 0.1 }
    },
    LUCK: {
        id: 'luck',
        name: '幸运',
        icon: 'star-shield',
        description: '暴击率 +5%',
        effect: { critChance: 0.05 }
    },
    // --- iter-14 passives -------------------------------------------------
    // The three new passives all hook into existing player stats so the level-
    // up roller pool grows without any new code path. `dodgeChance` is summed
    // (capped at 0.6 in entities.js) and consulted before damage is applied;
    // `magnetMult` is reused for Pickup Magnet+ which stacks multiplicatively
    // on the existing MAGNET passive; `damageReduction` is summed and clamped
    // to a soft 0.6 cap on the consumer side so the player can't go fully
    // immortal even with five stacks.
    DODGE: {
        id: 'dodge',
        name: '闪避',
        icon: 'boots',
        description: '闪避率 +5%',
        effect: { dodgeChance: 0.05 }
    },
    MAGNET_PLUS: {
        id: 'magnet_plus',
        name: '强力磁石',
        icon: 'crystal',
        description: '拾取范围 +35%',
        effect: { magnetMult: 0.35 }
    },
    DAMAGE_REDUCTION: {
        id: 'damage_reduction',
        name: '壁垒',
        icon: 'star-shield',
        description: '受到伤害 -8%',
        effect: { damageReduction: 0.08 }
    }
};

// ---------------------------------------------------------------------------
// Enemies
// Five distinct archetypes + legacy types kept for backwards compat.
// New archetype flags (all optional):
//   ranged:     fires projectiles at the player
//   splitter:   on death, spawns splitChildren × ENEMIES.splitInto
//   dasher:     charges forward in short bursts
//   shielded:   takes reduced damage until shield breaks
// ---------------------------------------------------------------------------
export const ENEMIES = {
    BAT: {
        id: 'bat',
        name: '蝙蝠',
        archetype: 'chaser',
        hp: 15,
        speed: 110,
        damage: 10,
        exp: 10,
        color: '#8844ff',
        size: 12
    },
    ZOMBIE: {
        id: 'zombie',
        name: '僵尸',
        archetype: 'chaser',
        hp: 30,
        speed: 70,
        damage: 15,
        exp: 15,
        color: '#44aa44',
        size: 18
    },
    SKELETON: {
        id: 'skeleton',
        name: '骷髅',
        archetype: 'chaser',
        hp: 25,
        speed: 95,
        damage: 12,
        exp: 12,
        color: '#dddddd',
        size: 14
    },
    WOLF: {
        id: 'wolf',
        name: '恐狼',
        archetype: 'dasher',
        dasher: true,
        dashSpeed: 320,
        dashInterval: 3.5,
        dashDuration: 0.6,
        hp: 40,
        speed: 150,
        damage: 20,
        exp: 20,
        color: '#aa6644',
        size: 16
    },
    GOLEM: {
        id: 'golem',
        name: '石魔像',
        archetype: 'shielded',
        shielded: true,
        shieldHp: 60,
        damageReduction: 0.5,
        hp: 120,
        speed: 45,
        damage: 30,
        exp: 50,
        color: '#888888',
        size: 28
    },
    GHOST: {
        id: 'ghost',
        name: '幽灵',
        archetype: 'chaser',
        hp: 20,
        speed: 130,
        damage: 18,
        exp: 18,
        color: '#88ccff',
        size: 15,
        ghost: true
    },
    // --- New archetypes --------------------------------------------------
    MAGE: {
        id: 'mage',
        name: '邪教徒',
        archetype: 'ranged',
        ranged: true,
        firingRange: 360,
        keepDistance: 260,
        projectileSpeed: 220,
        projectileDamage: 14,
        fireCooldown: 2.4,
        hp: 28,
        speed: 70,
        damage: 8,
        exp: 22,
        color: '#cc44cc',
        size: 14
    },
    SLIME: {
        id: 'slime',
        name: '史莱姆',
        archetype: 'splitter',
        splitter: true,
        splitCount: 2,
        hp: 55,
        speed: 65,
        damage: 14,
        exp: 24,
        color: '#33cc88',
        size: 20
    },
    SLIMELING: {
        id: 'slimeling',
        name: '小史莱姆',
        archetype: 'chaser',
        hp: 18,
        speed: 105,
        damage: 8,
        exp: 6,
        color: '#66ddaa',
        size: 10
    },
    // --- v2.4 additions: bomber (self-destructs) + illusionist (clone) ---
    BOMBER: {
        id: 'bomber',
        name: '自爆兵',
        archetype: 'bomber',
        bomber: true,
        fuseRange: 80, // begins countdown when within this distance
        fuseTime: 1.4, // seconds before detonation
        blastRadius: 120,
        blastDamage: 40,
        hp: 35,
        speed: 120,
        damage: 10,
        exp: 28,
        color: '#ff6644',
        size: 14
    },
    ILLUSIONIST: {
        id: 'illusionist',
        name: '幻术师',
        archetype: 'illusionist',
        illusionist: true,
        cloneCooldown: 5.5,
        cloneCount: 2,
        hp: 42,
        speed: 95,
        damage: 12,
        exp: 30,
        color: '#cc88ff',
        size: 15
    }
};

// Splitter produces this type (lookup by id to avoid circular assignment).
ENEMIES.SLIME.splitInto = 'slimeling';

// ---------------------------------------------------------------------------
// Bosses
// Mid-boss at 5:00, final boss at 10:00 (default). Each has a signature ability.
// ---------------------------------------------------------------------------
export const BOSSES = {
    REAPER: {
        id: 'reaper',
        name: '死神',
        hp: 2500,
        speed: 80,
        damage: 40,
        exp: 500,
        color: '#220033',
        size: 48,
        boss: true,
        ability: 'summon',
        spawnAt: 300 // 5 minutes
    },
    VOID_LORD: {
        id: 'void_lord',
        name: '虚空领主',
        hp: 6000,
        speed: 60,
        damage: 60,
        exp: 1200,
        color: '#550077',
        size: 64,
        boss: true,
        ability: 'charge',
        spawnAt: 600 // 10 minutes
    },
    // --- v2.4 mid/late bosses --------------------------------------------
    NECROMANCER: {
        id: 'necromancer',
        name: '死灵法师',
        hp: 4200,
        speed: 70,
        damage: 50,
        exp: 850,
        color: '#3a1a4a',
        size: 54,
        boss: true,
        ability: 'summon',
        spawnAt: 450 // 7:30
    },
    CHRONO_LICH: {
        id: 'chrono_lich',
        name: '时光巫妖',
        hp: 10000,
        speed: 55,
        damage: 75,
        exp: 2000,
        color: '#0b2a4a',
        size: 72,
        boss: true,
        ability: 'charge',
        spawnAt: 720 // 12:00
    },
    // --- iter-14 tundra final boss ---------------------------------------
    // IceQueen is a frost-palette variant of the 10-minute boss. The tundra
    // stage swaps her in for VoidLord via `bossOverrides`; on other stages she
    // never auto-spawns. Listed here so the boss list, daily-mode replays and
    // achievement registry can reference her by id without a special case.
    ICE_QUEEN: {
        id: 'ice_queen',
        name: '冰雪女王',
        hp: 6200,
        speed: 55,
        damage: 60,
        exp: 1300,
        color: '#88ccff',
        size: 66,
        boss: true,
        ability: 'charge',
        // Listed at 660 to keep the BOSSES timeline strictly ascending
        // (Reaper 300 < Necro 450 < VoidLord 600 < IceQueen 660 < ChronoLich
        // 720). Tundra's `bossOverrides` swaps her into VoidLord's 600 slot
        // at runtime; this raw value is never read on tundra (the override
        // path uses the source boss's spawnAt + offset).
        spawnAt: 660,
        iceQueen: true // visual flag, read by entities renderer for frost halo
    },
    // --- 个人版：高难弹幕 Boss，考验走位而非纯数值碾压 --------------------
    BLOOD_TYRANT: {
        id: 'blood_tyrant',
        name: '鲜血暴君',
        hp: 9000,
        speed: 95,
        damage: 70,
        exp: 1500,
        color: '#7a0f2b',
        size: 60,
        boss: true,
        ability: 'barrage',
        barrageCount: 14,
        barrageSpeed: 170,
        barrageDamage: 30,
        spawnAt: 540 // 9:00，在死灵法师与虚空领主之间施加走位压力
    },
    DOOM_BRINGER: {
        id: 'doom_bringer',
        name: '末日审判者',
        hp: 20000,
        speed: 80,
        damage: 100,
        exp: 4000,
        color: '#3d0a4f',
        size: 80,
        boss: true,
        ability: 'barrage',
        barrageCount: 20,
        barrageSpeed: 200,
        barrageDamage: 45,
        spawnAt: 840 // 14:00，终局前的硬核门槛
    }
};

// ---------------------------------------------------------------------------
// Wave director: each entry is a window [from, to) (seconds) listing the pool
// of enemies that may spawn, plus a spawn-rate multiplier. The director falls
// back to the final entry once gameTime exceeds the last window.
// ---------------------------------------------------------------------------
export const WAVES = [
    { from: 0, to: 30, pool: ['bat', 'zombie'], spawnMult: 1.0, label: '开局' },
    { from: 30, to: 60, pool: ['bat', 'zombie', 'skeleton'], spawnMult: 1.1, label: '第 2 波' },
    {
        from: 60,
        to: 90,
        pool: ['zombie', 'skeleton', 'mage'],
        spawnMult: 1.15,
        label: '邪教入侵'
    },
    {
        from: 90,
        to: 120,
        pool: ['skeleton', 'wolf', 'ghost', 'mage'],
        spawnMult: 1.2,
        label: '狼群'
    },
    {
        from: 120,
        to: 180,
        pool: ['wolf', 'ghost', 'slime', 'mage', 'bomber'],
        spawnMult: 1.3,
        label: '分裂狂潮'
    },
    {
        from: 180,
        to: 240,
        pool: ['wolf', 'golem', 'ghost', 'slime', 'bomber'],
        spawnMult: 1.4,
        label: '先锋军团'
    },
    {
        from: 240,
        to: 300,
        pool: ['golem', 'ghost', 'slime', 'mage', 'illusionist'],
        spawnMult: 1.5,
        label: '高压围攻'
    },
    {
        from: 300,
        to: 420,
        pool: ['wolf', 'golem', 'ghost', 'slime', 'mage', 'bomber', 'illusionist'],
        spawnMult: 1.6,
        label: '死神之后'
    },
    {
        from: 420,
        to: 600,
        pool: ['golem', 'slime', 'mage', 'ghost', 'wolf', 'illusionist'],
        spawnMult: 1.75,
        label: '战事升级'
    },
    {
        from: 600,
        to: Infinity,
        pool: ['golem', 'slime', 'mage', 'ghost', 'wolf', 'skeleton', 'bomber', 'illusionist'],
        spawnMult: 2.0,
        label: '终局之战'
    }
];

// ---------------------------------------------------------------------------
// Achievements: condition evaluated at end-of-run + continuously in-game.
// `check(ctx)` returns true when unlocked. `ctx` = { game, run }
// ---------------------------------------------------------------------------
export const ACHIEVEMENTS = [
    {
        id: 'first_blood',
        name: '第一滴血',
        icon: 'knife',
        description: '击败你的第一个敌人。',
        check: (c) => c.game.kills >= 1
    },
    {
        id: 'slayer_100',
        name: '百夫长',
        icon: 'whip',
        description: '单局击败 100 个敌人。',
        check: (c) => c.game.kills >= 100
    },
    {
        id: 'slayer_1000',
        name: '军团终结者',
        icon: 'trophy',
        description: '单局击败 1000 个敌人。',
        check: (c) => c.game.kills >= 1000
    },
    {
        id: 'boss_slayer',
        name: '击倒死神',
        icon: 'soul',
        description: '击败中期 Boss 死神。',
        check: (c) => !!c.run.bossesDefeated?.reaper
    },
    {
        id: 'void_breaker',
        name: '虚空破灭',
        icon: 'orbit',
        description: '击败虚空领主。',
        check: (c) => !!c.run.bossesDefeated?.void_lord
    },
    {
        id: 'survive_5min',
        name: '五分钟之火',
        icon: 'frost',
        description: '存活 5 分钟。',
        check: (c) => c.game.gameTime >= 300
    },
    {
        id: 'survive_10min',
        name: '十分钟泰坦',
        icon: 'armor',
        description: '存活 10 分钟。',
        check: (c) => c.game.gameTime >= 600
    },
    {
        id: 'survive_15min',
        name: '一刻钟',
        icon: 'crystal',
        description: '存活 15 分钟。',
        check: (c) => c.game.gameTime >= 900
    },
    {
        id: 'weapon_max',
        name: '精通',
        icon: 'star',
        description: '任意武器升到满级。',
        check: (c) => !!c.run.maxedWeapon
    },
    {
        id: 'untouchable',
        name: '滴水不漏',
        icon: 'star-shield',
        description: '连续 60 秒不受伤害。',
        check: (c) => (c.run.longestUnhit || 0) >= 60
    },
    {
        id: 'xp_hoarder',
        name: '经验收藏家',
        icon: 'crystal',
        description: '单局收集 100 颗经验球。',
        check: (c) => (c.run.orbsCollected || 0) >= 100
    },
    {
        id: 'level_20',
        name: '升级狂魔',
        icon: 'might',
        description: '角色达到 20 级。',
        check: (c) => c.game.player?.level >= 20
    },
    // --- v2.4 additions ---------------------------------------------------
    {
        id: 'speed_demon',
        name: '速度恶魔',
        icon: 'boots',
        description: '在现实时间 5 分钟内击败虚空领主。',
        check: (c) =>
            !!c.run.bossesDefeated?.void_lord && (c.run.realSecondsToVoidLord || Infinity) < 300
    },
    {
        id: 'no_hit_boss',
        name: '无伤对决',
        icon: 'armor',
        description: '在不受伤害的情况下击败任意 Boss。',
        check: (c) => !!c.run.noHitBoss
    },
    {
        id: 'max_all',
        name: '全员满级',
        icon: 'star',
        description: '单局内所有武器栏位全部满级。',
        check: (c) => (c.run.maxedWeaponCount || 0) >= 6
    },
    {
        id: 'early_evolve',
        name: '抢先进化',
        icon: 'wand',
        description: '在 7 分钟前进化一把武器。',
        check: (c) => !!c.run.evolvedBefore?.sevenMin
    },
    {
        id: 'triple_build',
        name: '三重威胁',
        icon: 'blaster',
        description: '累计完成 3 种不同武器搭配的对局。',
        check: (c) => (c.game.save?.totals?.uniqueBuilds || 0) >= 3
    },
    {
        id: 'zen_5min',
        name: '禅意行者',
        icon: 'heart',
        description: '不拾取任何被动技能存活 5 分钟。',
        check: (c) => c.game.gameTime >= 300 && (c.run.passivesPicked || 0) === 0
    },
    // --- iter-20: hidden / easter-egg achievements ------------------------
    // These three are intentionally undocumented in the gallery's tooltip
    // copy until they're earned (the UI reveals them once unlocked). Their
    // `hidden: true` flag is read by ui.js to gate the description preview.
    {
        id: 'konami_code',
        name: '科乐美秘籍',
        icon: 'blaster',
        description: '发现传说中的作弊码，解锁复古射线枪。',
        hidden: true,
        check: (c) => !!c.run.konamiCode
    },
    {
        id: 'speedrun_plus',
        name: '速通达人',
        icon: 'orbit',
        description: '在现实时间 5 分钟内击败一只大 Boss，解锁角色残影特效。',
        hidden: true,
        // The tracker sets `run.fastBossClear` whenever any boss falls in
        // under 300 wall-clock seconds. Reaper on the Crypt stage (4:00
        // spawn) is the only viable path; on Forest it's intentionally
        // unreachable without pause-abuse, which the speedrun anchor
        // already filters out.
        check: (c) => !!c.run.fastBossClear
    },
    {
        id: 'pacifist_provoked',
        name: '和平主义者',
        icon: 'heart',
        description: '零击杀存活 60 秒——让世界替你打工，解锁特殊 Boss 称号。',
        hidden: true,
        check: (c) => (c.run.pacifistTimer || 0) >= 60 && c.game.kills === 0
    }
];

// ---------------------------------------------------------------------------
// Unlocks: achievement id → weapon id granted as starter-weapon option.
// ---------------------------------------------------------------------------
export const UNLOCKS = {
    first_blood: { weapon: 'magic_wand' },
    slayer_100: { weapon: 'knife' },
    survive_5min: { weapon: 'orbit' },
    boss_slayer: { weapon: 'lightning' },
    survive_10min: { weapon: 'mine' },
    // v2.4 unlocks
    survive_15min: { weapon: 'boomerang' },
    void_breaker: { weapon: 'frost_nova' },
    speed_demon: { weapon: 'soul_drain' },
    // iter-20: easter-egg unlocks. Konami grants a starter weapon, the
    // other two unlock cosmetic flags consumed by the renderer / UI but
    // are still surfaced as standard UNLOCKS entries so the achievement
    // gallery can show their reward chip consistently.
    konami_code: { weapon: 'retro_blaster' },
    speedrun_plus: { cosmetic: 'sprite_trail' },
    pacifist_provoked: { cosmetic: 'boss_title_pacifist' }
};
