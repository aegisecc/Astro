// Renders the Astro logo into PWA icons, the favicon and Android launcher icons.
import sharp from 'sharp';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';

const layers = (stroke, sw) => `<g fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></g>`;
// icon: rounded teal tile with the dark logo. pad = fraction of the tile left around the glyph.
const tile = (size, { rounded = true, pad = 0.24, bg = '#10D4A8' } = {}) => {
  const g = size * (1 - pad * 2), s = g / 24, o = size * pad;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${rounded ? size * 0.22 : 0}" fill="${bg}"/>
  <g transform="translate(${o} ${o}) scale(${s})">${layers('#050711', 2.4)}</g></svg>`;
};
const png = (svg, file) => sharp(Buffer.from(svg)).png().toFile(file);

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/favicon.svg', tile(64));
await png(tile(192), 'public/icons/icon-192.png');
await png(tile(512), 'public/icons/icon-512.png');
await png(tile(512, { rounded: false, pad: 0.3 }), 'public/icons/maskable-512.png');
await png(tile(180, { rounded: false }), 'public/icons/apple-touch-icon.png');

// Android launcher icons (only once the native project exists)
const res = 'android/app/src/main/res';
if (existsSync(res)) {
  const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (const [d, k] of Object.entries(dens)) {
    const dir = `${res}/mipmap-${d}`; mkdirSync(dir, { recursive: true });
    await png(tile(48 * k), `${dir}/ic_launcher.png`);
    await png(tile(48 * k, { rounded: false }).replace('rx="0"', `rx="${24 * k}"`), `${dir}/ic_launcher_round.png`);
    // adaptive foreground: 108dp canvas, glyph inside the 66dp safe zone, transparent bg
    await png(tile(108 * k, { rounded: false, pad: 0.33, bg: 'none' }), `${dir}/ic_launcher_foreground.png`);
  }
  const bgXml = `${res}/values/ic_launcher_background.xml`;
  writeFileSync(bgXml, `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#10D4A8</color>\n</resources>\n`);
}
console.log('icons done');
