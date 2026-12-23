import { CONFIG } from './config.js';

let tile;

// A small repeating, cached floor texture keeps the playfield readable at low cost.
function floorTile() {
    if (tile || typeof document === 'undefined') return tile;
    tile = document.createElement('canvas');
    tile.width = 192;
    tile.height = 192;
    const c = tile.getContext('2d');
    if (!c) return null;
    c.strokeStyle = 'rgba(205,225,213,.055)';
    c.lineWidth = 1;
    for (let y = 0; y <= 192; y += 48) {
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(192, y);
        c.stroke();
        for (let x = y % 96 ? 24 : 0; x < 192; x += 48) {
            c.beginPath();
            c.moveTo(x, y);
            c.lineTo(x, y + 48);
            c.stroke();
        }
    }
    for (let i = 0; i < 35; i++) {
        const x = ((i * 73 + 17) % 188) + 2;
        const y = ((i * 47 + 11) % 188) + 2;
        c.fillStyle = i % 3 ? 'rgba(220,230,190,.10)' : 'rgba(0,0,0,.12)';
        c.beginPath();
        c.ellipse(x, y, 2 + (i % 3), 1, -0.4, 0, Math.PI * 2);
        c.fill();
    }
    // Small, low-contrast tufts break up the floor without obscuring pickups.
    for (const [x, y] of [
        [27, 30],
        [116, 72],
        [68, 133],
        [163, 167]
    ]) {
        c.fillStyle = 'rgba(8,25,25,.17)';
        c.beginPath();
        c.ellipse(x, y + 2, 8, 3, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = 'rgba(133,183,128,.22)';
        for (const dx of [-5, 0, 5]) {
            c.beginPath();
            c.ellipse(x + dx * 0.6, y - 2, 2, 5, dx * 0.13, 0, Math.PI * 2);
            c.fill();
        }
    }
    return tile;
}

export function drawFloor(ctx, camera) {
    const texture = floorTile();
    if (!texture) return;
    const x = Math.floor(camera.worldX / 192) * 192;
    const y = Math.floor(camera.worldY / 192) * 192;
    for (let ty = y; ty < camera.worldY + CONFIG.CANVAS_HEIGHT + 192; ty += 192) {
        for (let tx = x; tx < camera.worldX + CONFIG.CANVAS_WIDTH + 192; tx += 192) {
            ctx.drawImage(texture, tx, ty);
        }
    }
}
