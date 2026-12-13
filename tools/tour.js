// Walk through every screen and save screenshots: node tour.js <outdir>
const fs = require('fs');
const out = process.argv[2];
fs.mkdirSync(out, { recursive: true });
const W = +(process.env.W || 2000), H = +(process.env.H || 1080);
(async () => {
  const list = await (await fetch('http://127.0.0.1:9333/json')).json();
  const page = list.find(t => t.type === 'page' && t.url.includes('index.html'));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0; const pend = {}; const logs = [];
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) pend[d.id](d); if (d.method === 'Runtime.exceptionThrown') logs.push('EXC ' + JSON.stringify(d.params.exceptionDetails.exception && d.params.exceptionDetails.exception.description || d.params.exceptionDetails.text)); if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') logs.push('ERR ' + d.params.args.map(a => a.value || a.description).join(' ')); };
  await new Promise(r => ws.onopen = r);
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  const ev = async e => { const r = await send('Runtime.evaluate', { expression: `(async()=>{${e}})()`, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) logs.push('STEP-EXC ' + (r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description)); return r.result.result && r.result.result.value; };
  const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 70 }); fs.writeFileSync(`${out}/${name}.jpg`, Buffer.from(r.result.data, 'base64')); };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const steps = JSON.parse(fs.readFileSync(process.env.STEPS, 'utf8'));
  for (const [name, code, delay] of steps) {
    const v = await ev(code);
    await wait(delay || 1200);
    if (name) await shot(name);
    console.log(name || '-', v !== undefined ? JSON.stringify(v).slice(0, 300) : '');
  }
  console.log('LOGS:\n' + logs.join('\n'));
  ws.close();
})();
