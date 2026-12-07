// Copies the open-source UI fonts (SIL Open Font License) from the
// @fontsource packages into src/renderer/assets/fonts.
//
// Usage: npm run fonts
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'src', 'renderer', 'assets', 'fonts');
fs.mkdirSync(out, { recursive: true });

const files = [
  ['@fontsource/poppins', 'poppins-latin-400-normal.woff2'],
  ['@fontsource/poppins', 'poppins-latin-500-normal.woff2'],
  ['@fontsource/poppins', 'poppins-latin-600-normal.woff2'],
  ['@fontsource/tajawal', 'tajawal-arabic-400-normal.woff2'],
  ['@fontsource/tajawal', 'tajawal-arabic-500-normal.woff2'],
  ['@fontsource/tajawal', 'tajawal-arabic-700-normal.woff2'],
];

for (const [pkg, file] of files) {
  fs.copyFileSync(path.join(root, 'node_modules', pkg, 'files', file), path.join(out, file));
}
fs.copyFileSync(path.join(root, 'node_modules', '@fontsource/poppins', 'LICENSE'), path.join(out, 'OFL-Poppins.txt'));
fs.copyFileSync(path.join(root, 'node_modules', '@fontsource/tajawal', 'LICENSE'), path.join(out, 'OFL-Tajawal.txt'));
console.log('Fonts copied to src/renderer/assets/fonts');
