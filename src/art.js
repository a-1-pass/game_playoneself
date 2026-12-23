/**
 * Local raster artwork produced for the Chinese mobile edition.
 * Images are optional at runtime: tests and the first frames use canvas art.
 */

const IMAGE_CACHE = new Map();

const ENEMY_ART = Object.freeze({
    bat: 'bat',
    zombie: 'zombie',
    skeleton: 'skeleton',
    wolf: 'wolf',
    mage: 'mage',
    ghost: 'ghost',
    golem: 'skeleton',
    slime: 'ghost',
    slimeling: 'ghost',
    bomber: 'zombie',
    illusionist: 'mage',
    reaper: 'ghost',
    necromancer: 'mage',
    void_lord: 'mage',
    ice_queen: 'ghost'
});

const ICON_ART = Object.freeze({
    whip: 'whip',
    wand: 'wand',
    magic_wand: 'wand',
    knife: 'knife',
    orbit: 'orbit',
    lightning: 'orbit',
    mine: 'mine',
    garlic: 'garlic',
    frost: 'frost',
    frost_nova: 'frost',
    soul: 'soul',
    soul_drain: 'soul',
    boomerang: 'boomerang',
    blaster: 'blaster',
    retro_blaster: 'blaster',
    heart: 'heart',
    max_hp: 'heart',
    recovery: 'heart',
    armor: 'armor',
    boots: 'boots',
    movespeed: 'boots',
    dodge: 'boots',
    might: 'might',
    area: 'orbit',
    cooldown: 'wand',
    crystal: 'crystal',
    magnet: 'crystal',
    magnet_plus: 'crystal',
    growth: 'crystal',
    luck: 'star-shield',
    star_shield: 'star-shield',
    'star-shield': 'star-shield',
    damage_reduction: 'star-shield',
    star: 'ui:star',
    trophy: 'ui:star',
    coin: 'ui:coin',
    gem: 'ui:gem',
    pause: 'ui:pause',
    play: 'ui:play',
    settings: 'ui:settings',
    skill: 'ui:skill'
});

function loadImage(src) {
    if (typeof Image === 'undefined') return null;
    let image = IMAGE_CACHE.get(src);
    if (!image) {
        image = new Image();
        image.decoding = 'async';
        image.src = src;
        IMAGE_CACHE.set(src, image);
    }
    return image.complete && image.naturalWidth > 0 ? image : null;
}

export function getPlayerArt() {
    return loadImage('./assets/sprites/player.png');
}

export function getEnemyArt(id) {
    const name = ENEMY_ART[id];
    return name ? loadImage(`./assets/sprites/${name}.png`) : null;
}

export function getStageArt(id) {
    return ['forest', 'crypt', 'tundra'].includes(id)
        ? loadImage(`./assets/maps/${id}.webp`)
        : null;
}

export function getIconPath(key) {
    const mapped = ICON_ART[key] || 'star';
    if (mapped.startsWith('ui:')) return `./assets/icons/ui-${mapped.slice(3)}.png`;
    return `./assets/sprites/${mapped}.png`;
}

export function iconHtml(key, className = '') {
    const cls = className ? ` class="${className}"` : '';
    return `<img${cls} src="${getIconPath(key)}" alt="" aria-hidden="true" draggable="false">`;
}
