/**
 * @module config
 * @description Engine-wide constants and enumerations. Single source of truth
 * for canvas size, max entity counts, weapon/passive caps, version string and
 * the localStorage key. Tweaking gameplay balance starts here (see also
 * `BALANCE.md`).
 *
 * Dependencies: none.
 *
 * Exports:
 *   - {object} CONFIG          numeric constants + version
 *   - {object} GameState       finite-state-machine labels (frozen)
 *   - {object} Difficulty      per-tier multipliers (frozen)
 *   - {string} STORAGE_KEY     localStorage slot name
 */

// ---------------------------------------------------------------------------
// PERSONAL EDITION BALANCE — every new gameplay number lives here.
// Lower enemy steps / raise player steps for easier mowing; pool caps protect
// low-end phones when cooldown cheats produce extreme projectile counts.
// ---------------------------------------------------------------------------
export const BALANCE = Object.freeze({
    LEVEL_STEP: 5,
    ENEMY_HP_STEP: 1.8,
    ENEMY_DMG_STEP: 1.5,
    PLAYER_DAMAGE_STEP: 2.15,
    PLAYER_HP_STEP: 1.55,
    EXP_BASE: 80,
    EXP_GROWTH: 1.35,
    // 经验球价值每分钟 ×1.3，配合指数需求曲线，后期升级慢但仍可持续。
    EXP_ORB_MINUTE_GROWTH: 1.3,
    // 铁匠铺挖矿：每次消耗金币，概率与矿石能力待定
    MINE_COST: 100,
    MINE_ANIM_MS: 820,
    // 矿石属性波动：每挖到一块矿石时按此区间随机纯度（乘算基础属性）
    ORE_ROLL_MIN: 0.8,
    ORE_ROLL_MAX: 1.2,
    // 铁匠铺打造：熔炼时的二次小幅波动、同色共鸣、动画时长
    FORGE_VARIANCE_MIN: 0.95,
    FORGE_VARIANCE_MAX: 1.05,
    FORGE_SAME_COLOR_BONUS: 1.1,
    FORGE_SMELT_ANIM_MS: 900,
    FORGE_ASSEMBLE_ANIM_MS: 780,
    COIN_BASE_DROP: 1,
    COIN_BOSS_BONUS: 100,
    ELITE_CHANCE: 0.1,
    ELITE_HP_MULT: 3,
    ELITE_DMG_MULT: 1.5,
    CHEST_DROP_CHANCE: 0.3,
    CHEST_OPEN_MS: 1000,
    DAILY_KILL_TARGET: 150,
    DAILY_SURVIVE_TARGET: 300,
    DAILY_COIN_TARGET: 500,
    DAILY_REWARD_BASE: 150,
    CHECKIN_REWARD_BASE: 100,
    EVENT_EXP_SECONDS: 30,
    EVENT_COIN_SECONDS: 20,
    EVENT_BOSS_TIME_MULT: 0.5,
    COMBO_WINDOW: 10,
    COMBO_DAMAGE_CAP: 100,
    COMBO_GOLD_THRESHOLD: 100,
    BURN_DURATION: 3,
    BURN_TICK: 0.5,
    SLOW_DURATION: 2,
    SLOW_CAP: 0.65,
    KNOCKBACK_BOSS_MULT: 0.15,
    KNOCKBACK_ELITE_MULT: 0.4,
    EXECUTE_CAP: 0.35,
    CLOSE_RANGE: 180,
    SHIELD_RECHARGE_DELAY: 4,
    SHIELD_RECHARGE_RATE: 0.25,
    REVIVE_HP_PCT: 0.5,
    REVIVE_INVINCIBILITY: 2,
    LOW_HP_THRESHOLD: 0.35,
    PROJECTILE_REDUCTION_CAP: 0.75,
    LOW_HP_REDUCTION_CAP: 0.6,
    ELITE_CHANCE_CAP: 0.5,
    HIT_STOP_SECONDS: 0.05,
    CRIT_SHAKE: 0.25,
    FLOAT_GRAVITY: 150,
    FLOAT_SCALE_SECONDS: 0.2,
    TRAIL_INTERVAL: 0.045,
    TELEGRAPH_SECONDS: 0.3,
    PROJECTILE_CAP: 480,
    TELEGRAPH_CAP: 48,
    CHEAT_TITLE_TAPS: 5,
    CHEAT_TITLE_WINDOW_MS: 2200,
    CHEAT_HOLD_MS: 3000,
    CHEAT_GOLD: 99999,
    CHEAT_LEVELS: 10,
    CHEAT_WAVES: 5,
    CHEAT_BOSS_PERCENT: 0.2,
    CHEAT_BOSS_TICK: 0.25,
    CHEAT_NO_COOLDOWN_INTERVAL: 1 / 60,
    CHEAT_ATTACK_SPEED_MULT: 0.1,
    CHEAT_MOVE_SPEED_MULT: 2,
    UPGRADE_PITY_THRESHOLD: 2,
    // 稀有度随等级递增：各品质（白/蓝/紫/橙/金红）的解锁等级。
    // 新武器卡受等级门槛限制；已持有武器的升级卡不受限。
    QUALITY_UNLOCK_LEVEL: Object.freeze([0, 0, 3, 6, 10]),
    AFFIX_ROLL_LEVELS: Object.freeze([3, 5]),
    AFFIX_PROMOTE_COUNT: 3,
    RATING_THRESHOLDS: Object.freeze([500, 2500, 10000, 40000]),
    // 小镇主菜单建筑点击反馈时长（毫秒）
    TOWN_PICK_DELAY_MS: 220
});

/** Compact large values without losing their sign or finite-number safety. */
export function formatNumber(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '0';
    const abs = Math.abs(n);
    if (abs < 1000) return String(Math.round(n));
    const units = ['K', 'M', 'B', 'T'];
    let scaled = abs;
    let unit = '';
    for (let i = 0; i < units.length && scaled >= 1000; i++) {
        scaled /= 1000;
        unit = units[i];
    }
    const digits = scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2;
    return `${n < 0 ? '-' : ''}${scaled.toFixed(digits).replace(/\.0+$|(\.\d*?)0+$/, '$1')}${unit}`;
}

export const CONFIG = {
    CANVAS_WIDTH: 1200, // viewport width (camera projection size)
    CANVAS_HEIGHT: 800, // viewport height
    // World/arena bounds (iter-10): the player roams a 2400×1600 arena and the
    // camera follows them, keeping them centred unless they bump up against an
    // arena edge. The renderer translates by `-camera.worldX + viewport/2` so
    // entity coords stay in arena space everywhere except `_drawGrid` (which
    // intentionally tiles in screen space). See `_updateCamera()` in main.js.
    ARENA_WIDTH: 2400,
    ARENA_HEIGHT: 1600,
    PLAYER_SPEED: 240, // px / second (was 4 px/frame => 240 @ 60fps)
    PLAYER_SIZE: 20,
    MAX_ENEMIES: 300,
    MAX_ENEMY_PROJECTILES: 600,
    MAX_ENEMY_HAZARDS: 24,
    SPAWN_RADIUS: 900,
    DESPAWN_RADIUS: 1200,
    EXP_ORB_LIFETIME: 30, // seconds
    INVINCIBILITY_TIME: 0.5, // seconds
    PICKUP_DISTANCE: 32,
    MAGNET_BASE: 160,
    MAX_WEAPONS: 6,
    MAX_PASSIVES: 6,
    WEAPON_MAX_LEVEL: 5,
    WEAPON_EVOLVE_LEVEL: 5,
    PASSIVE_MAX_STACK: 5,
    TARGET_FPS: 60,
    GRID_SIZE: 50, // background grid overlay step
    SPATIAL_CELL_SIZE: 64, // spatial-hash cell size for broad-phase collision
    DT_CLAMP: 0.05, // max dt per frame (s); guards against tab-resume explosions
    WAVE_DURATION: 30, // seconds per wave announcement
    HIGHSCORE_SLOTS: 10,
    // --- v2.4: speedrun + launch tuning ---------------------------------
    SPEEDRUN_SEED: 0x5357524e, // 'SPRN' — deterministic per run
    SPEEDRUN_SPLITS: [60, 180, 300, 450, 600, 720], // secs: 1,3,5,7.5,10,12 min
    SPEEDRUN_MAX_SLOTS: 10,
    LEADERBOARD_PAGE_SIZE: 20, // how many rows the scroll UI renders at a time
    EARLY_EVOLVE_THRESHOLD: 420, // seconds — used by Early Evolve achievement
    NOVA_SLOW_DEFAULT: 0.5, // fallback slow % when def omits slowPct
    BOMBER_DEFAULT_RADIUS: 120, // used if data.js omits blastRadius
    // --- v2.5: polish + reflection -------------------------------------
    SEEN_BUILDS_CAP: 1000, // hard upper bound on unique builds tracked in totals
    VERSION: '2.8.0'
};

export const GameState = Object.freeze({
    MENU: 'menu',
    PLAYING: 'playing',
    PAUSED: 'paused',
    LEVEL_UP: 'levelup',
    GAMEOVER: 'gameover',
    SETTINGS: 'settings'
});

export const Difficulty = Object.freeze({
    EASY: { id: 'easy', label: '简单', hpMult: 0.75, dmgMult: 0.75, spawnMult: 0.8 },
    NORMAL: { id: 'normal', label: '普通', hpMult: 1.0, dmgMult: 1.0, spawnMult: 1.0 },
    HARD: { id: 'hard', label: '困难', hpMult: 1.3, dmgMult: 1.25, spawnMult: 1.25 },
    NIGHTMARE: { id: 'nightmare', label: '噩梦', hpMult: 1.75, dmgMult: 1.5, spawnMult: 1.6 }
});

export const STORAGE_KEY = 'vs_clone_save_v2';
export const SPEEDRUN_STORAGE_KEY = 'speedrun_highscores';
