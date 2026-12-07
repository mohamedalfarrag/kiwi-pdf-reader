// Developer helper: launches KIWI, runs a few UI steps and saves a
// screenshot after each one. Useful for checking layouts (LTR/RTL) quickly.
//
// Usage:
//   npx electron scripts/screenshot.js [file.pdf]
// Environment:
//   KIWI_SHOT_DIR  folder for the PNG files (default: ./screenshots)
//   KIWI_STEPS     JSON array of { "name", "js", "wait", "open", "closeWindow", "size" } steps
const { app } = require('electron');
const fs = require('fs');
const path = require('path');

const outDir = process.env.KIWI_SHOT_DIR || path.join(process.cwd(), 'screenshots');
const steps = JSON.parse(process.env.KIWI_STEPS || '[{"name":"start","js":"0"}]');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Keep test settings apart from the real ones.
app.setPath('userData', path.join(app.getPath('temp'), 'kiwi-screenshot-profile'));

app.on('browser-window-created', (_e, win) => {
  win.webContents.once('did-finish-load', async () => {
    fs.mkdirSync(outDir, { recursive: true });
    await wait(2500);
    for (const step of steps) {
      // Optional: open another file as if Explorer sent it, or close the window.
      if (step.open) win.webContents.send('open-file', step.open);
      if (step.closeWindow) win.close();
      if (step.size) win.setSize(step.size[0], step.size[1]);
      try {
        const result = await win.webContents.executeJavaScript(step.js || '0', true);
        if (result !== undefined && result !== 0) console.log(step.name, '=>', JSON.stringify(result));
      } catch (err) {
        console.error(step.name, 'failed:', err.message);
      }
      await wait(step.wait || 900);
      const img = await win.webContents.capturePage();
      fs.writeFileSync(path.join(outDir, `${step.name}.png`), img.toPNG());
    }
    app.quit();
  });
});

require('../src/main/main.js');
