// Genera los iconos de la PWA (SVG + PNG) para SetPoint a partir de un SVG maestro.
// Uso: npm run icons
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicDir = resolve(__dirname, '..', 'public');
await mkdir(publicDir, { recursive: true });

const NAVY = '#0d1b3e';
const NAVY_2 = '#1b2f63';
const BLUE = '#2563eb';
const LIME = '#c8f135';

/** Balón de vóley estilizado (trazo blanco) centrado en 512x512. */
function ballGroup({ scale = 1, cx = 256, cy = 256, stroke = '#ffffff', accent = LIME } = {}) {
  return `
  <g transform="translate(${cx} ${cy}) scale(${scale}) translate(-256 -256)">
    <circle cx="256" cy="256" r="132" fill="none" stroke="${stroke}" stroke-width="22" />
    <path d="M244 126 C 292 170 318 232 314 300" fill="none" stroke="${stroke}" stroke-width="20" stroke-linecap="round" />
    <path d="M140 178 C 214 196 286 258 314 356" fill="none" stroke="${stroke}" stroke-width="20" stroke-linecap="round" />
    <path d="M150 344 C 222 322 306 322 372 348" fill="none" stroke="${stroke}" stroke-width="20" stroke-linecap="round" />
    <circle cx="358" cy="160" r="30" fill="${accent}" />
  </g>`;
}

/** Icono completo con fondo (para PNG / apple-touch). */
function fullIconSvg({ rounded = true, maskable = false } = {}) {
  const scale = maskable ? 0.82 : 1;
  const radius = rounded ? 112 : 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${NAVY_2}"/>
      <stop offset="1" stop-color="${NAVY}"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.22" cy="0.16" r="0.8">
      <stop offset="0" stop-color="${BLUE}" stop-opacity="0.55"/>
      <stop offset="1" stop-color="${BLUE}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="512" height="512" rx="${radius}" fill="url(#bg)"/>
  <rect width="512" height="512" rx="${radius}" fill="url(#glow)"/>
  ${ballGroup({ scale })}
</svg>`;
}

/** Favicon compacto (fondo redondeado + balón). */
const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${NAVY_2}"/>
      <stop offset="1" stop-color="${NAVY}"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="120" fill="url(#bg)"/>
  ${ballGroup({ scale: 1.06 })}
</svg>`;

async function renderPng(svg, size, file) {
  await sharp(Buffer.from(svg)).resize(size, size).png({ compressionLevel: 9 }).toFile(resolve(publicDir, file));
}

await writeFile(resolve(publicDir, 'favicon.svg'), faviconSvg, 'utf8');
await renderPng(fullIconSvg({ rounded: true }), 180, 'apple-touch-icon.png');
await renderPng(fullIconSvg({ rounded: true }), 192, 'pwa-192x192.png');
await renderPng(fullIconSvg({ rounded: true }), 512, 'pwa-512x512.png');
await renderPng(fullIconSvg({ rounded: false, maskable: true }), 512, 'pwa-maskable-512x512.png');

console.log('Iconos generados en public/: favicon.svg, apple-touch-icon.png, pwa-192x192.png, pwa-512x512.png, pwa-maskable-512x512.png');
