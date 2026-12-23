/**
 * service-worker.js
 *
 * 离线缓存 + 自动更新：
 *   - index.html / JS / CSS 走「网络优先」，每次联网都拿最新版，
 *     避免玩家被旧缓存卡在英文版或旧布局；断网时回退到缓存。
 *   - 其余静态资源（图标等）走「缓存优先」，节省流量。
 *   - 每次发版 bump CACHE 版本号，activate 时清掉旧缓存。
 *
 * No build step, no Workbox, no dependencies.
 */
/* eslint-env serviceworker */
/* global self, caches, fetch */

const CACHE = 'survivor-zh-v3.2.0';
const ASSETS = [
    './',
    './index.html',
    './styles.css',
    './manifest.json',
    './src/main.js',
    './src/config.js',
    './src/data.js',
    './src/entities.js',
    './src/weapons.js',
    './src/systems.js',
    './src/effects.js',
    './src/audio.js',
    './src/input.js',
    './src/ui.js',
    './src/i18n.js',
    './src/storage.js',
    './src/achievements.js',
    './src/affix.js',
    './src/cheat.js',
    './src/combat.js',
    './src/daily.js',
    './src/floor.js',
    './src/haptics.js',
    './src/keymap.js',
    './src/konami.js',
    './src/meta.js',
    './src/pool.js',
    './src/replay.js',
    './src/spatial-hash.js',
    './src/stages.js',
    './src/tutorial.js',
    './docs/hero.svg',
    './docs/og-card.svg'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches
            .open(CACHE)
            .then((cache) => cache.addAll(ASSETS))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((keys) =>
                Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
            )
            .then(() => self.clients.claim())
    );
});

// 页面与代码需要及时更新；图片等静态资源可以长期用缓存。
function isNetworkFirst(req) {
    if (req.mode === 'navigate') return true;
    const path = new URL(req.url).pathname;
    return /\.(html|js|css|json)$/.test(path);
}

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;
    // Only same-origin GETs are handled; everything else passes through.
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;

    if (isNetworkFirst(req)) {
        event.respondWith(
            fetch(req)
                .then((res) => {
                    if (res && res.status === 200) {
                        const copy = res.clone();
                        caches.open(CACHE).then((c) => c.put(req, copy));
                    }
                    return res;
                })
                .catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html')))
        );
        return;
    }

    event.respondWith(
        caches.match(req).then(
            (hit) =>
                hit ||
                fetch(req)
                    .then((res) => {
                        if (res && res.status === 200) {
                            const copy = res.clone();
                            caches.open(CACHE).then((c) => c.put(req, copy));
                        }
                        return res;
                    })
                    .catch(() => caches.match('./index.html'))
        )
    );
});
