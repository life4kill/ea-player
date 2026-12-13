// Tiny CDP driver: node cdp.js "<js expression>" [screenshot.png]
const fs = require('fs');
(async () => {
  const [expr, shot] = process.argv.slice(2);
  const list = await (await fetch('http://127.0.0.1:9333/json')).json();
  const page = list.find(t => t.type === 'page' && t.url.includes('index.html'));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0; const pend = {};
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) pend[d.id](d); };
  await new Promise(r => ws.onopen = r);
  if (process.env.W) await send('Emulation.setDeviceMetricsOverride', { width: +process.env.W, height: +process.env.H, deviceScaleFactor: 1, mobile: false });
  if (expr) {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    console.log(JSON.stringify(r.result.result ? r.result.result.value : r.result, null, 1));
    if (r.result.exceptionDetails) console.log('EXC', JSON.stringify(r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description));
  }
  if (shot) {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(shot, Buffer.from(r.result.data, 'base64'));
    console.log('saved', shot);
  }
  ws.close();
})();
