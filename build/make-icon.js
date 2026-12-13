// Renders the app icon (SVG) to PNG using Electron. Run: electron build/make-icon.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
<defs>
 <linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8b5cf6"/><stop offset="0.55" stop-color="#6366f1"/><stop offset="1" stop-color="#22d3ee"/></linearGradient>
 <linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>
</defs>
<rect x="16" y="16" width="480" height="480" rx="112" fill="url(#g)"/>
<rect x="16" y="16" width="480" height="480" rx="112" fill="url(#s)"/>
<path d="M196 150v212a14 14 0 0 0 21 12l170-106a14 14 0 0 0 0-24L217 138a14 14 0 0 0-21 12z" fill="#fff"/>
</svg>`;

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 512, height: 512, show: false, transparent: true, frame: false, webPreferences: { offscreen: true } });
  await w.loadURL('data:text/html,' + encodeURIComponent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`));
  await new Promise(r => setTimeout(r, 500));
  const img = await w.webContents.capturePage({ x: 0, y: 0, width: 512, height: 512 });
  const out = [path.join(__dirname, 'icon.png'), path.join(__dirname, '..', 'src', 'renderer', 'assets', 'icon.png')];
  out.forEach(f => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, img.resize({ width: 512, height: 512 }).toPNG()); });
  console.log('icon written', out);
  app.quit();
});
