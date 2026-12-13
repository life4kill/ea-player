// Sample-accurate audio glitch test: node audiotest2.js <channelId> <bridge:auto|off> <seconds>
(async () => {
  const [chId, mode, secs] = process.argv.slice(2);
  const list = await (await fetch('http://127.0.0.1:9333/json')).json();
  const page = list.find(t => t.type === 'page' && t.url.includes('index.html'));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0; const pend = {}; const logs = {};
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id && pend[d.id]) pend[d.id](d);
    if (d.method === 'Runtime.consoleAPICalled') {
      const txt = d.params.args.map(a => a.value || a.description || '').join(' ');
      if (/audio|timestamp|gap|silent|dropping|overlap|dts|pts/i.test(txt)) { const k = txt.replace(/[\d.]+/g, '#').slice(0, 110); logs[k] = (logs[k] || 0) + 1; }
    }
  };
  await new Promise(r => ws.onopen = r);
  await send('Runtime.enable');
  const expr = `(async () => {
    mpegts.LoggingControl.enableAll = true;
    App.settings.audioBridge = '${mode}';
    const ch = App.content.live.byId.get('${chId}');
    App.go('live'); await new Promise(r => setTimeout(r, 300));
    App.playChannel(ch, [ch], { mode: 'full' });
    const v = Player.video;
    const t0 = Date.now(); while (v.currentTime < 0.5 && Date.now() - t0 < 20000) await new Promise(r => setTimeout(r, 200));
    if (v.currentTime < 0.5) return { error: 'did not start' };
    await new Promise(r => setTimeout(r, 2000));
    v.muted = false; v.volume = 0.02;
    const ac = new AudioContext({ sampleRate: 48000 });
    const src = ac.createMediaStreamSource(v.captureStream());
    const sp = ac.createScriptProcessor(4096, 2, 1);
    const startW0 = Date.now(); const sg = []; const offB = api.events.onBridge(b => { if (b.lastSourceGap) sg.push(b.lastSourceGap.ms + 'ms@' + ((b.lastSourceGap.at - startW0) / 1000).toFixed(1) + 's'); });
    const curBuf = () => v.buffered.length ? v.buffered.end(v.buffered.length - 1) - v.currentTime : 0; let minBuf = 99; const bufT = setInterval(() => { minBuf = Math.min(minBuf, curBuf()); }, 100); const gapAt = [];
    let total = 0, zeroRuns = 0, zeroRunSamples = 0, run = 0, prev = 0, clicks = 0, maxAbs = 0;
    const sink = ac.createGain(); sink.gain.value = 0;
    sp.onaudioprocess = e => {
      const L = e.inputBuffer.getChannelData(0);
      for (let i = 0; i < L.length; i++) {
        const x = L[i]; total++;
        if (Math.abs(x) > maxAbs) maxAbs = Math.abs(x);
        if (x === 0) run++;
        else { if (run >= 48 && run < 48000 * 2) { zeroRuns++; zeroRunSamples += run; gapAt.push((run/48).toFixed(0) + 'ms@' + ((Date.now() - startW0) / 1000).toFixed(1) + 's'); } run = 0; }
        if (Math.abs(x - prev) > 0.6 && Math.abs(prev) < 0.05) clicks++;   // sudden jump out of near-silence
        prev = x;
      }
    };
    src.connect(sp); sp.connect(sink); sink.connect(ac.destination);
    let waits = 0; const onW = () => waits++; v.addEventListener('waiting', onW);
    const startT = v.currentTime, startW = Date.now();
    await new Promise(r => setTimeout(r, ${+secs * 1000}));
    v.removeEventListener('waiting', onW);
    const played = v.currentTime - startT, wall = (Date.now() - startW) / 1000;
    ac.close(); clearInterval(bufT); offB();
    let behind = 0; if (v.buffered.length) behind = v.buffered.end(v.buffered.length - 1) - v.currentTime;
    return { bridge: Player.bridgeInfo && Player.bridgeInfo.mode, audioCodec: Player.mediaInfo && Player.mediaInfo.audioCodec, seconds: +(total / 48000).toFixed(1), zeroGaps_over1ms: zeroRuns, zeroGapMs: +(zeroRunSamples / 48).toFixed(0), clicks, waits, playedVsWall: +(played / wall).toFixed(4), bufferAheadSec: +behind.toFixed(2), peak: +maxAbs.toFixed(3), minBufferSec: +minBuf.toFixed(2), gapAt, sourceGapsArrived: sg, liveDelay: Player.jitter ? Player.jitter.target : null };
  })()`;
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  console.log(JSON.stringify(r.result.result ? r.result.result.value : r.result));
  console.log('player log lines about audio/timestamps:', JSON.stringify(logs, null, 1));
  await send('Runtime.evaluate', { expression: 'mpegts.LoggingControl.enableAll = false; Player.close()' });
  ws.close();
})();
