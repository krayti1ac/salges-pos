import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const React = require('react');
const { ImageResponse } = require('next/og');

const ROOT_DIR = process.cwd();
const APP_DIR = path.join(ROOT_DIR, 'app');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const ICONS_DIR = path.join(PUBLIC_DIR, 'icons');

/**
 * SALGES Mobile POS emblem in 512x512 coordinate space:
 * - Compact handheld PDA terminal + speaker slot + home dot
 * - Electric cyan ticket lines + emerald POS validation checkmark
 */
const EMBLEM_SHAPES = [
  { type: 'rect', props: { x: 144, y: 68, width: 224, height: 376, rx: 38, fill: '#FFFFFF' } },
  { type: 'rect', props: { x: 226, y: 84, width: 60, height: 10, rx: 5, fill: '#94A3B8' } },
  { type: 'rect', props: { x: 166, y: 108, width: 180, height: 268, rx: 18, fill: '#0F172A' } },
  { type: 'rect', props: { x: 192, y: 138, width: 128, height: 18, rx: 9, fill: '#38BDF8' } },
  { type: 'rect', props: { x: 192, y: 172, width: 92, height: 14, rx: 7, fill: '#7DD3FC' } },
  { type: 'circle', props: { cx: 256, cy: 276, r: 52, fill: '#10B981' } },
  {
    type: 'path',
    props: {
      d: 'M232 276L249 293L282 258',
      stroke: '#FFFFFF',
      strokeWidth: 14,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    },
  },
  { type: 'circle', props: { cx: 256, cy: 410, r: 14, fill: '#2563EB' } },
];

function buildStandaloneSvg() {
  const shapesMarkup = EMBLEM_SHAPES.map(({ type, props }) => {
    const attrs = Object.entries(props)
      .map(([key, val]) => `${key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}="${val}"`)
      .join(' ');
    return `    <${type} ${attrs} />`;
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" fill="none">
  <defs>
    <linearGradient id="posBgGrad" x1="32" y1="20" x2="480" y2="492" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#0EA5E9" />
      <stop offset="50%" stop-color="#2563EB" />
      <stop offset="100%" stop-color="#4F46E5" />
    </linearGradient>
    <radialGradient id="posGlow" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(150 100) rotate(45) scale(310)">
      <stop offset="0%" stop-color="#7DD3FC" stop-opacity="0.34" />
      <stop offset="100%" stop-color="#7DD3FC" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="posRim" x1="48" y1="24" x2="464" y2="488" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.48" />
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0.22" />
    </linearGradient>
  </defs>
  <rect x="20" y="20" width="472" height="472" rx="112" fill="url(#posBgGrad)" />
  <rect x="20" y="20" width="472" height="472" rx="112" fill="url(#posGlow)" />
  <rect x="24" y="24" width="464" height="464" rx="108" fill="none" stroke="url(#posRim)" stroke-width="5" />
  <g transform="translate(256 256) scale(0.84) translate(-256 -256)">
${shapesMarkup}
  </g>
</svg>
`;
}

async function renderHighResPng({ maskable = false } = {}) {
  const badgeSize = maskable ? 1024 : 944;
  const svgSize = maskable ? 680 : 790;

  const emblemSvg = React.createElement(
    'svg',
    {
      width: svgSize,
      height: svgSize,
      viewBox: '0 0 512 512',
      fill: 'none',
    },
    ...EMBLEM_SHAPES.map((item, idx) =>
      React.createElement(item.type, { ...item.props, key: idx }),
    ),
  );

  const badge = React.createElement(
    'div',
    {
      style: {
        width: badgeSize,
        height: badgeSize,
        borderRadius: maskable ? 0 : 224,
        background: 'linear-gradient(135deg, #0EA5E9 0%, #2563EB 50%, #4F46E5 100%)',
        border: maskable ? 'none' : '10px solid rgba(255, 255, 255, 0.28)',
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
        overflow: 'hidden',
      },
    },
    React.createElement('div', {
      style: {
        position: 'absolute',
        top: -150,
        left: -140,
        width: 680,
        height: 680,
        borderRadius: 9999,
        background:
          'radial-gradient(circle, rgba(125, 211, 252, 0.34) 0%, rgba(125, 211, 252, 0) 70%)',
        display: 'flex',
      },
    }),
    emblemSvg,
  );

  const root = React.createElement(
    'div',
    {
      style: {
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'transparent',
      },
    },
    badge,
  );

  const response = new ImageResponse(root, { width: 1024, height: 1024 });
  return Buffer.from(await response.arrayBuffer());
}

async function main() {
  fs.mkdirSync(ICONS_DIR, { recursive: true });
  fs.writeFileSync(path.join(PUBLIC_DIR, 'icon.svg'), buildStandaloneSvg(), 'utf8');

  const tmpAnyPath = path.join(ICONS_DIR, '_tmp-any-1024.png');
  const tmpMaskablePath = path.join(ICONS_DIR, '_tmp-maskable-1024.png');

  fs.writeFileSync(tmpAnyPath, await renderHighResPng({ maskable: false }));
  fs.writeFileSync(tmpMaskablePath, await renderHighResPng({ maskable: true }));

  const pyScript = `
import os
from PIL import Image

app_dir = ${JSON.stringify(APP_DIR)}
public_dir = ${JSON.stringify(PUBLIC_DIR)}
icons_dir = ${JSON.stringify(ICONS_DIR)}
any_img = Image.open(${JSON.stringify(tmpAnyPath)}).convert('RGBA')
mask_img = Image.open(${JSON.stringify(tmpMaskablePath)}).convert('RGB')

for size in [32, 48, 96, 192, 512]:
    resized = any_img.resize((size, size), Image.Resampling.LANCZOS)
    resized.save(os.path.join(icons_dir, f'icon-{size}x{size}.png'), format='PNG', optimize=True)

for size in [192, 512]:
    any_resized = any_img.resize((size, size), Image.Resampling.LANCZOS)
    any_resized.save(os.path.join(public_dir, f'icon-{size}.png'), format='PNG', optimize=True)
    mask_resized = mask_img.resize((size, size), Image.Resampling.LANCZOS)
    mask_resized.save(os.path.join(icons_dir, f'icon-maskable-{size}x{size}.png'), format='PNG', optimize=True)

apple_icon = mask_img.resize((180, 180), Image.Resampling.LANCZOS)
apple_icon.save(os.path.join(public_dir, 'apple-touch-icon.png'), format='PNG', optimize=True)

ico_sizes = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
any_img.save(os.path.join(public_dir, 'favicon.ico'), format='ICO', sizes=ico_sizes)
if os.path.isdir(app_dir):
    any_img.save(os.path.join(app_dir, 'favicon.ico'), format='ICO', sizes=ico_sizes)
print('Generated SALGES Mobile POS icons successfully.')
`;

  execFileSync('python', ['-c', pyScript], { stdio: 'inherit' });

  fs.rmSync(tmpAnyPath, { force: true });
  fs.rmSync(tmpMaskablePath, { force: true });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
