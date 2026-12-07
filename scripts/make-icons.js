// Generates the app icon, the PDF file-type icon and the in-app logo mark
// from the official horizontal logo in brand/logo/kiwi-logo-horizontal.svg.
//
// Usage: npm run icons
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const pngToIco = require('png-to-ico').default || require('png-to-ico');

const root = path.join(__dirname, '..');
const logoSvg = path.join(root, 'brand', 'logo', 'kiwi-logo-horizontal.svg');
const buildDir = path.join(root, 'build');
const brandDir = path.join(root, 'brand', 'logo');
const rendererAssets = path.join(root, 'src', 'renderer', 'assets');

const BROWN = '#85603C';
const CREAM = '#F7EFC8';
const SIZES = [16, 24, 32, 48, 64, 128, 256];

async function extractMark() {
  // The SVG viewBox is 479.61 x 187.61; the kiwi book mark sits on the left.
  const scale = 8;
  const full = await sharp(logoSvg, { density: 72 * scale }).png().toBuffer();
  const meta = await sharp(full).metadata();
  const markWidth = Math.round(meta.width * (200 / 479.61));
  const region = await sharp(full)
    .extract({ left: 0, top: 0, width: markWidth, height: meta.height })
    .png()
    .toBuffer();
  // Crop to the visible pixels (ignore faint anti-aliasing noise).
  const { data, info } = await sharp(region).raw().toBuffer({ resolveWithObject: true });
  let minX = info.width, minY = info.height, maxX = 0, maxY = 0;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * 4 + 3] > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  const mark = await sharp(region)
    .extract({ left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 })
    .toBuffer();
  const m = await sharp(mark).metadata();
  const side = Math.max(m.width, m.height);
  // Square canvas with a small margin so the icon breathes.
  const pad = Math.round(side * 0.06);
  const canvas = side + pad * 2;
  return sharp({
    create: { width: canvas, height: canvas, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: mark, left: Math.round((canvas - m.width) / 2), top: Math.round((canvas - m.height) / 2) }])
    .png()
    .toBuffer();
}

async function makeFileIcon(markPng) {
  // A cream "page" with a folded corner, the kiwi mark and a brown PDF label.
  const S = 512;
  const svg = `
  <svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 512 512">
    <path d="M96 24h232l120 120v320a24 24 0 0 1-24 24H96a24 24 0 0 1-24-24V48a24 24 0 0 1 24-24z" fill="${CREAM}" stroke="${BROWN}" stroke-width="16"/>
    <path d="M328 24v96a24 24 0 0 0 24 24h96" fill="none" stroke="${BROWN}" stroke-width="16"/>
    <rect x="40" y="350" width="300" height="120" rx="22" fill="${BROWN}"/>
    <text x="190" y="438" font-family="Arial Rounded MT Bold, Arial, sans-serif" font-weight="700" font-size="92" fill="${CREAM}" text-anchor="middle">PDF</text>
  </svg>`;
  const mark = await sharp(markPng).resize(190, 190).toBuffer();
  return sharp(Buffer.from(svg))
    .composite([{ input: mark, left: 150, top: 148 }])
    .png()
    .toBuffer();
}

async function writeIco(srcPng, target) {
  const pngs = await Promise.all(SIZES.map((s) => sharp(srcPng).resize(s, s).png().toBuffer()));
  fs.writeFileSync(target, await pngToIco(pngs));
}

(async () => {
  fs.mkdirSync(buildDir, { recursive: true });
  fs.mkdirSync(rendererAssets, { recursive: true });

  const mark = await extractMark();
  const mark512 = await sharp(mark).resize(512, 512).png().toBuffer();
  fs.writeFileSync(path.join(buildDir, 'icon.png'), mark512);
  fs.writeFileSync(path.join(brandDir, 'kiwi-mark-512.png'), mark512);
  fs.writeFileSync(path.join(rendererAssets, 'kiwi-mark.png'), await sharp(mark).resize(256, 256).png().toBuffer());
  await writeIco(mark, path.join(buildDir, 'icon.ico'));

  const fileIcon = await makeFileIcon(mark);
  fs.writeFileSync(path.join(buildDir, 'file-pdf.png'), fileIcon);
  await writeIco(fileIcon, path.join(buildDir, 'file-pdf.ico'));

  fs.copyFileSync(logoSvg, path.join(rendererAssets, 'kiwi-logo.svg'));
  console.log('Icons written to build/, brand/logo/ and src/renderer/assets/');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
