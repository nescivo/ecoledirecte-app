// Génère les icônes PNG du site (PWA, iPhone) à partir de public/icons/icon.svg. Nécessite Playwright.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
(async () => {
  const dir = path.join(__dirname, '../public/icons');
  const svg = fs.readFileSync(path.join(dir, 'icon.svg'), 'utf8');
  const b = await chromium.launch();
  for (const [name, size, round] of [['icon-192.png', 192, false], ['icon-512.png', 512, false], ['apple-touch-icon.png', 180, false], ['favicon-32.png', 32, true]]) {
    const p = await b.newPage({ viewport: { width: size, height: size } });
    const style = round ? `border-radius:${size * 0.22}px;overflow:hidden` : '';
    await p.setContent(`<html><body style="margin:0;background:transparent"><div style="width:${size}px;height:${size}px;${style}">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</div></body></html>`);
    await p.screenshot({ path: path.join(dir, name), omitBackground: true });
    await p.close();
  }
  await b.close();
})();
