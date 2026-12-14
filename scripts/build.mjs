import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
const coreSource = fs.readFileSync(path.join(rootDir, 'src/core.js'), 'utf8');

const USERSCRIPT_HEADER = `// ==UserScript==
// @name         Misskey Manual Reload
// @name:ja      Misskey 手動更新 (リアルタイム更新停止)
// @namespace    https://github.com/yomiplush/misskey-manual-reload
// @version      ${pkg.version}
// @description  Stop real-time timeline updates on Misskey.io and refresh manually via swipe/pull, drag, or scroll. Accessibility tool for neurodivergent users.
// @description:ja misskey.io のリアルタイム更新を止め、スワイプ・ドラッグ・スクロールで手動更新するアクセシビリティスクリプト（iOS Userscripts / Android Firefox Tampermonkey 対応）
// @author       YomiPlush
// @license      MIT
// @homepageURL  https://github.com/yomiplush/misskey-manual-reload
// @supportURL   https://github.com/yomiplush/misskey-manual-reload/issues
// @downloadURL  https://raw.githubusercontent.com/yomiplush/misskey-manual-reload/main/userscript/misskey-manual-reload.user.js
// @updateURL    https://raw.githubusercontent.com/yomiplush/misskey-manual-reload/main/userscript/misskey-manual-reload.user.js
// @match        https://misskey.io/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

`;

// 1. Write userscript
const userscriptDir = path.join(rootDir, 'userscript');
fs.mkdirSync(userscriptDir, { recursive: true });
fs.writeFileSync(
  path.join(userscriptDir, 'misskey-manual-reload.user.js'),
  USERSCRIPT_HEADER + coreSource,
  'utf8'
);

// 2. Write extension content-main.js
const extensionDir = path.join(rootDir, 'extension');
fs.mkdirSync(extensionDir, { recursive: true });
fs.writeFileSync(
  path.join(extensionDir, 'content-main.js'),
  `// Auto-generated from src/core.js by scripts/build.mjs — do not edit directly.\n\n` + coreSource,
  'utf8'
);

// 3. Generate minimal crisp PNG icons (16, 48, 128) without external dependencies
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function createIconPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const radius = size * 0.22;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter type 0
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      const nx = (x + 0.5) / size;
      const ny = (y + 0.5) / size;

      // Rounded rect mask
      const dx = Math.max(radius - x, 0, x - (size - 1 - radius));
      const dy = Math.max(radius - y, 0, y - (size - 1 - radius));
      const inside = dx * dx + dy * dy <= radius * radius;

      if (!inside) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
        continue;
      }

      // Background: calm dark slate (#222730) with Misskey-green border (#86b300)
      const edgeDist = Math.min(x, y, size - 1 - x, size - 1 - y);
      const isBorder = edgeDist < Math.max(1, size * 0.06);

      // Pause bars inside center (two crisp vertical bars)
      const inLeftBar = nx >= 0.30 && nx <= 0.43 && ny >= 0.28 && ny <= 0.72;
      const inRightBar = nx >= 0.57 && nx <= 0.70 && ny >= 0.28 && ny <= 0.72;

      if (inLeftBar || inRightBar) {
        // Soft white glyph
        raw[idx] = 244;
        raw[idx + 1] = 247;
        raw[idx + 2] = 240;
        raw[idx + 3] = 255;
      } else if (isBorder) {
        // Misskey accent green (#86b300)
        raw[idx] = 134;
        raw[idx + 1] = 179;
        raw[idx + 2] = 0;
        raw[idx + 3] = 255;
      } else {
        // Calm dark slate (#222730)
        raw[idx] = 34;
        raw[idx + 1] = 39;
        raw[idx + 2] = 48;
        raw[idx + 3] = 255;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const iconsDir = path.join(extensionDir, 'icons');
fs.mkdirSync(iconsDir, { recursive: true });
for (const size of [16, 32, 48, 128]) {
  fs.writeFileSync(path.join(iconsDir, `icon${size}.png`), createIconPng(size));
}

// 4. Validate manifest.json & _locales
const manifest = JSON.parse(fs.readFileSync(path.join(extensionDir, 'manifest.json'), 'utf8'));
if (manifest.version !== pkg.version) {
  throw new Error(`Manifest version (${manifest.version}) does not match package.json (${pkg.version})`);
}
if (!manifest.default_locale) {
  throw new Error('manifest.json must declare default_locale when using __MSG_*__');
}

const localesDir = path.join(extensionDir, '_locales');
for (const locale of fs.readdirSync(localesDir)) {
  const msgPath = path.join(localesDir, locale, 'messages.json');
  const messages = JSON.parse(fs.readFileSync(msgPath, 'utf8'));
  const desc = messages.extDescription && messages.extDescription.message;
  if (!desc || desc.length > 132) {
    throw new Error(`Locale "${locale}" extDescription must be 1..132 chars (got ${desc ? desc.length : 0})`);
  }
}

console.log(`Built misskey-manual-reload v${pkg.version}:`);
console.log('  - userscript/misskey-manual-reload.user.js');
console.log('  - extension/content-main.js');
console.log('  - extension/icons/icon{16,32,48,128}.png');
console.log('  - validated manifest.json & _locales (en, ja)');
