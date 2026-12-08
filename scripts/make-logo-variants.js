// Builds the logo variants of the KIWI brand kit from the master logo
// (brand/logo/kiwi-logo-horizontal.svg) and copies them to the site.
//   kiwi-mark.svg           the kiwi-book mark alone, full colour
//   kiwi-logo-reversed.svg  full logo for dark backgrounds (cream wordmark)
//   kiwi-logo-mono.svg      one-colour logo (brown, sun and seeds knocked out to white)
//   kiwi-mark-mono.svg      one-colour mark
// Run: node scripts/make-logo-variants.js
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const logoDir = path.join(root, 'brand', 'logo');
const siteImg = path.join(root, 'site', 'assets', 'img');
const master = fs.readFileSync(path.join(logoDir, 'kiwi-logo-horizontal.svg'), 'utf8');

const MARK_START = '<path class="cls-1"';
const cut = master.indexOf(MARK_START);
if (cut < 0) throw new Error('Mark not found in the master logo');
const head = master.slice(0, cut);
const tail = master.slice(cut);

const BROWN = '#85603c';
const CREAM = '#f7efc8';

function write(name, svg) {
  fs.writeFileSync(path.join(logoDir, name), svg);
  fs.writeFileSync(path.join(siteImg, name), svg);
  console.log('wrote', name);
}

function setFill(svg, cls, colour) {
  return svg.replace(new RegExp(`(\\.${cls} \\{\\s*fill: )#[0-9a-f]{6}`, 'i'), `$1${colour}`);
}

// Mark alone: the wordmark starts at x = 232, so a narrower viewBox crops it,
// and the wordmark paths are removed.
const markOnly = (head.replace(/<path class="cls-[34]"[^>]*\/>\s*/g, '') + tail)
  .replace('viewBox="0 0 525.7 208.74"', 'viewBox="0 0 206.4 208.74"')
  .replace('aria-label="KIWI PDF Reader"', 'aria-label="KIWI"');
write('kiwi-mark.svg', markOnly);

// Reversed: wordmark paths use a new cream class; the seeds keep ink.
const reversedHead = head
  .replace(/<path class="cls-[34]"/g, '<path class="cls-8"')
  .replace('</style>', `  .cls-8 {\n        fill: ${CREAM};\n      }\n    </style>`);
write('kiwi-logo-reversed.svg', reversedHead + tail);

// Mono: every shape brown, the sun and the seeds of the mark white.
function mono(svg) {
  let out = svg;
  for (const cls of ['cls-1', 'cls-2', 'cls-4', 'cls-6', 'cls-7']) out = setFill(out, cls, BROWN);
  out = setFill(out, 'cls-5', '#ffffff');
  out = setFill(out, 'cls-3', '#ffffff');
  return out;
}
const monoHead = head
  .replace(/<path class="cls-3"/g, '<path class="cls-4"');
write('kiwi-logo-mono.svg', mono(monoHead + tail));
write('kiwi-mark-mono.svg', mono(markOnly));
