// Mock Xtream Codes server for testing Nova IPTV
const http = require('http');
const https = require('https');
const PORT = 8099;
const HLS_BASE = 'https://test-streams.mux.dev/x36xhzz/';
const VARIANT = 'url_0/193039199_mp4_h264_aac_hd_7.m3u8';
const MP4 = 'https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_1MB.mp4';

function get(url) {
  return new Promise((res, rej) => https.get(url, r => { const ch = []; r.on('data', c => ch.push(c)); r.on('end', () => res(Buffer.concat(ch))); }).on('error', rej));
}
let segs = null, segCache = {};
async function segments() {
  if (segs) return segs;
  const txt = (await get(HLS_BASE + VARIANT)).toString();
  const dir = HLS_BASE + VARIANT.replace(/[^/]+$/, '');
  segs = txt.split('\n').filter(l => l && !l.startsWith('#')).map(l => dir + l).slice(0, 12);
  return segs;
}

const cats = { live: [['1', 'TR | Ulusal'], ['2', 'TR | Spor'], ['3', 'TR | Haber'], ['4', 'XXX Adult 18+']], vod: [['10', 'Aksiyon'], ['11', 'Komedi'], ['12', 'Bilim Kurgu']], series: Array.from({ length: 25 }, (_, i) => [String(20 + i), ['GUNCEL TV DİZİLERİ','EXXEN DİZİLERİ','NETFLİX DİZİLERİ','GAİN DİZİLERİ','AMAZON DİZİLERİ','DİSNEY PLUS DİZİLERİ','TABİİ DİZİLERİ','HBO DİZİLERİ','MAX DİZİLERİ (BLU TV)','B*** CONNECT DİZİLERİ','APPLE DİZİLERİ','BBC-FOX-HULU-CBS DİZİLERİ','NBS-THE CW-PARAMOUNT DİZİLERİ ÇOK UZUN KATEGORİ','YERLİ ARŞİV DİZİLERİ','YABANCI ARŞİV DİZİLERİ','ÇOCUK DİZİLERİ','BELGESEL DİZİLERİ','YETİŞKİN ANİMASYON DİZİLERİ','KORE DİZİLERİ','TALKSHOW DİZİLERİ','ANİME DİZİ','DİNİ DİZİLERİ','EĞİTİM SETLERİ','SPOR','XXX YETİŞKİN'][i]]) };
const chNames = ['TRT 1', 'Show TV', 'Star TV', 'ATV', 'Kanal D', 'FOX', 'TV8', 'Kanal 7', 'Beyaz TV', 'TRT Spor', 'beIN Sports 1', 'beIN Sports 2', 'S Sport', 'A Spor', 'CNN Türk', 'NTV', 'Habertürk', 'TRT Haber', 'A Haber', 'Halk TV'];
const movies = [['Inception', 2010, 8.8], ['Interstellar', 2014, 8.7], ['The Dark Knight', 2008, 9.0], ['Matrix', 1999, 8.7], ['Gladiator', 2000, 8.5], ['Yahşi Batı', 2010, 7.0], ['Recep İvedik', 2008, 4.5], ['Dune', 2021, 8.0], ['Mad Max: Fury Road', 2015, 8.1], ['Arif V 216', 2018, 6.9], ['The Martian', 2015, 8.0], ['Blade Runner 2049', 2017, 8.0]];
const series = [['Breaking Bad', 2008], ['Kurtlar Vadisi', 2003], ['Dark', 2017], ['Ezel', 2009], ['The Office', 2005], ['Behzat Ç.', 2010]];

function svgSized(title, hue, w, h2) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h2}"><rect width="${w}" height="${h2}" fill="hsl(${hue},60%,35%)"/><text x="${w/2}" y="${h2/2}" font-family="Segoe UI" font-size="${Math.max(20, w/12)}" font-weight="700" fill="#fff" text-anchor="middle">${title.replace(/&/g, '&amp;').slice(0, 22)} ${w}x${h2}</text></svg>`;
}
const SIZES = [[300,450],[1280,720],[2000,3000],[500,500],null,[1920,300],[600,900],[800,1200]];
function svg(title, hue) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},70%,45%)"/><stop offset="1" stop-color="hsl(${(hue + 60) % 360},70%,15%)"/></linearGradient></defs><rect width="300" height="450" fill="url(#g)"/><text x="150" y="240" font-family="Segoe UI" font-size="30" font-weight="700" fill="#fff" text-anchor="middle">${title.replace(/&/g, '&amp;').slice(0, 18)}</text></svg>`;
}
function logo(title, hue) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120"><rect width="200" height="120" rx="16" fill="hsl(${hue},60%,40%)"/><text x="100" y="74" font-family="Segoe UI" font-size="34" font-weight="800" fill="#fff" text-anchor="middle">${title.replace(/&/g, '&amp;').slice(0, 8)}</text></svg>`;
}
const b64 = s => Buffer.from(s).toString('base64');

function liveStreams() {
  const out = [];
  let n = 1;
  for (let i = 0; i < 3000; i++) {
    const base = chNames[i % chNames.length];
    const cat = i < 12 ? '1' : i < 20 ? '2' : i < 2990 ? '3' : '4';
    out.push({ num: n++, name: i < 20 ? base + ' HD' : `${base} ${Math.floor(i / 20)} FHD`, stream_type: 'live', stream_id: 1000 + i, stream_icon: i < 40 ? `http://127.0.0.1:${PORT}/logo/${i}.svg` : `http://127.0.0.1:${PORT}/img/${i}.svg`, epg_channel_id: `ch${i}.tr`, added: '1700000000', category_id: cat, tv_archive: i < 5 ? 1 : 0, tv_archive_duration: i < 5 ? 3 : 0 });
  }
  return out;
}

http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  const p = u.pathname;
  // TV uygulamasını tarayıcıda denemek için: http://127.0.0.1:8099/tv/index.html (aynı adres: CORS sorunu yok)
  if (p.startsWith('/tv/')) {
    if (/local/i.test(decodeURIComponent(p))) { res.writeHead(404); return res.end(); }   // özel hesap dosyası sunulmaz
    const fp = require('path').join(__dirname, '..', '..', 'tv', decodeURIComponent(p.slice(4)).replace(/\.\.+/g, ''));
    const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };
    return require('fs').readFile(fp, (err, buf) => { if (err) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': types[require('path').extname(fp)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(buf); });
  }
  const q = Object.fromEntries(u.searchParams);
  const json = d => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(d)); };

  try {
    if (p === '/player_api.php') {
      if (q.username !== 'test' || q.password !== 'test') return json({ user_info: { auth: 0 } });
      const a = q.action;
      if (!a) return json({ user_info: { auth: 1, username: 'test', status: 'Active', exp_date: String(Math.floor(Date.now() / 1000) + 45 * 86400), is_trial: '0', active_cons: '0', max_connections: '2', created_at: '1690000000', allowed_output_formats: ['m3u8', 'ts'] }, server_info: { url: '127.0.0.1', port: String(PORT), timezone: 'Europe/Istanbul' } });
      if (a === 'get_live_categories') return json(cats.live.map(c => ({ category_id: c[0], category_name: c[1], parent_id: 0 })));
      if (a === 'get_vod_categories') return json(cats.vod.map(c => ({ category_id: c[0], category_name: c[1], parent_id: 0 })));
      if (a === 'get_series_categories') return json(cats.series.map(c => ({ category_id: c[0], category_name: c[1], parent_id: 0 })));
      if (a === 'get_live_streams') return json(liveStreams());
      if (a === 'get_vod_streams') return json(movies.map((m, i) => [m[0], m[1], m[2], i]).concat(Array.from({ length: 20000 }, (_, k) => [(k % 7 === 0 ? 'Çok Uzun Bir Film Adı Olan Bu Filmin İsmi Ekrana Sığmayabilir Bölüm ' : 'Film ') + k, 1970 + (k % 56), (k % 100) / 10, 12 + k])).map(m => ({ num: m[3] + 1, name: `TR: ${m[0]} (${m[1]})`, stream_type: 'movie', stream_id: 5000 + m[3], stream_icon: m[3] < 12 ? `http://127.0.0.1:${PORT}/poster/m${m[3]}.svg` : `http://127.0.0.1:${PORT}/img/${m[3]}.svg`, rating: String(m[2]), added: String(1700000000 + m[3] * 1000), category_id: String(10 + (m[3] % 3)), container_extension: m[3] % 5 === 0 ? 'mkv' : 'mp4' })));
      if (a === 'get_vod_streams_old') return json(movies.map((m, i) => ({ num: i + 1, name: `TR: ${m[0]} (${m[1]})`, stream_type: 'movie', stream_id: 5000 + i, stream_icon: `http://127.0.0.1:${PORT}/poster/m${i}.svg`, rating: String(m[2]), added: String(1700000000 + i * 1000), category_id: String(10 + (i % 3)), container_extension: 'mp4' })));
      if (a === 'get_series') return json(series.map((s, i) => [s[0], s[1], i]).concat(Array.from({ length: 4614 }, (_, k) => [(k % 9 === 0 ? 'Upuzun İsimli Bir Dizi: Gecenin Karanlığında Kaybolanlar ' : 'Dizi ') + k, 1990 + (k % 36), 6 + k])).map(s => ({ num: s[2] + 1, name: s[0], series_id: 7000 + s[2], cover: s[2] < 6 ? `http://127.0.0.1:${PORT}/poster/s${s[2]}.svg` : `http://127.0.0.1:${PORT}/img/${s[2]}.svg`, plot: `Özet` , genre: 'Dram, Suç', releaseDate: `-01-01`, rating: String((s[2] % 11)), last_modified: String(1700000000 + s[2]), category_id: String(20 + (s[2] % 25)), backdrop_path: [] })));
      if (a === 'get_series_old') return json(series.map((s, i) => ({ num: i + 1, name: s[0], series_id: 7000 + i, cover: `http://127.0.0.1:${PORT}/poster/s${i}.svg`, plot: `${s[0]} dizisinin kısa özeti.`, genre: 'Dram, Suç', releaseDate: `${s[1]}-01-01`, rating: '8.4', last_modified: String(1700000000 + i), category_id: i % 2 ? '21' : '20', backdrop_path: [] })));
      if (a === 'get_vod_info') { const i = (+q.vod_id - 5000) % movies.length; const m = movies[i] || movies[0]; return json({ info: { name: m[0], plot: `${m[0]} filminin sağlayıcıdan gelen özet metni. Uzun bir açıklama burada yer alır.`, cast: 'Oyuncu Bir, Oyuncu İki, Oyuncu Üç', director: 'Yönetmen Adı', genre: 'Aksiyon, Macera', releasedate: `${m[1]}-07-16`, rating: m[2], duration: '02:28:00', duration_secs: 8880, youtube_trailer: '', video: { codec_name: 'h264', width: 1280, height: 720 }, audio: { codec_name: 'aac', channels: 2 } }, movie_data: { stream_id: +q.vod_id, name: m[0], container_extension: 'mp4' } }); }
      if (a === 'get_series_info') {
        const i = (+q.series_id - 7000) % series.length;
        const eps = {};
        for (let s = 1; s <= 2; s++) eps[s] = Array.from({ length: 6 }, (_, e) => ({ id: String(90000 + i * 100 + s * 10 + e), episode_num: e + 1, title: `${series[i][0]} S0${s}E0${e + 1}`, container_extension: 'mp4', season: s, info: { plot: `Bölüm ${e + 1} özeti.`, duration: '00:45:00', movie_image: `http://127.0.0.1:${PORT}/poster/e${e}.svg` } }));
        return json({ seasons: [{ season_number: 1, name: '1. Sezon' }, { season_number: 2, name: '2. Sezon' }], info: { name: series[i][0], plot: `${series[i][0]} özeti.`, cast: 'A, B, C', genre: 'Dram', releaseDate: `${series[i][1]}-01-01`, rating: '8.4', cover: `http://127.0.0.1:${PORT}/poster/s${i}.svg` }, episodes: eps });
      }
      if (a === 'get_short_epg') {
        const t = Math.floor(Date.now() / 1000 / 1800) * 1800;
        return json({ epg_listings: Array.from({ length: 6 }, (_, k) => ({ title: b64(`Program ${k + 1}`), description: b64('Kısa EPG açıklaması'), start_timestamp: String(t + (k - 1) * 1800), stop_timestamp: String(t + k * 1800) })) });
      }
      return json([]);
    }
    if (p === '/xmltv.php') {
      const pad = n => String(n).padStart(2, '0');
      const f = d => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00 +0000`;
      let x = '<?xml version="1.0" encoding="UTF-8"?><tv>';
      const base = Math.floor(Date.now() / 3600e3) * 3600e3 - 3 * 3600e3;
      for (let i = 0; i < 300; i++) x += `<channel id="ch${i}.tr"><display-name>${chNames[i % 20]}</display-name></channel>`;
      for (let i = 0; i < 300; i++) for (let k = 0; k < 24; k++) x += `<programme start="${f(new Date(base + k * 3600e3))}" stop="${f(new Date(base + (k + 1) * 3600e3))}" channel="ch${i}.tr"><title lang="tr">${chNames[i % 20]} Programı ${k}</title><desc lang="tr">Açıklama &amp; detay ${k}</desc></programme>`;
      x += '</tv>';
      res.writeHead(200, { 'Content-Type': 'application/xml' }); return res.end(x);
    }
    if (p === '/get.php') {
      if (q.username !== 'test') { res.writeHead(401); return res.end(); }
      let m = `#EXTM3U url-tvg="http://127.0.0.1:${PORT}/xmltv.php?username=test&password=test"\n`;
      liveStreams().slice(0, 40).forEach(c => { m += `#EXTINF:-1 tvg-id="${c.epg_channel_id}" tvg-name="${c.name}" tvg-logo="${c.stream_icon}" group-title="${cats.live.find(x => x[0] === c.category_id)[1]}",${c.name}\nhttp://127.0.0.1:${PORT}/live/test/test/${c.stream_id}.ts\n`; });
      movies.forEach((mv, i) => { m += `#EXTINF:-1 tvg-name="${mv[0]}" tvg-logo="http://127.0.0.1:${PORT}/poster/m${i}.svg" group-title="VOD | Filmler",${mv[0]} (${mv[1]})\nhttp://127.0.0.1:${PORT}/movie/test/test/${5000 + i}.mp4\n`; });
      series.slice(0, 2).forEach((s, i) => { for (let e = 1; e <= 3; e++) m += `#EXTINF:-1 tvg-logo="http://127.0.0.1:${PORT}/poster/s${i}.svg" group-title="Diziler",${s[0]} S01 E0${e}\nhttp://127.0.0.1:${PORT}/series/test/test/${80000 + i * 10 + e}.mp4\n`; });
      res.writeHead(200, { 'Content-Type': 'audio/x-mpegurl' }); return res.end(m);
    }
    let mm;
    if ((mm = p.match(/^\/img\/(\d+)\.svg$/))) { const i = +mm[1]; const sz = SIZES[i % SIZES.length]; if (!sz) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); return res.end(svgSized('Görsel ' + i, (i * 53) % 360, sz[0], sz[1])); }
    if ((mm = p.match(/^\/poster\/(\w+)\.svg$/))) { const id = mm[1]; const i = parseInt(id.slice(1), 10); const t = id[0] === 'm' ? movies[i][0] : id[0] === 's' ? series[i][0] : 'Bölüm ' + (i + 1); res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); return res.end(svg(t, (i * 47) % 360)); }
    if ((mm = p.match(/^\/logo\/(\d+)\.svg$/))) { const i = +mm[1]; res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); return res.end(logo(chNames[i % 20].split(' ')[0], (i * 37) % 360)); }
    if ((mm = p.match(/^\/live\/test\/test\/1004\.(ts|m3u8)$/))) { res.writeHead(302, { Location: '<html><head><title>XUI.one - Debug Mode</title></head><body>Max connections reached</body></html>', 'Content-Type': 'text/html' }); return res.end('<html>debug</html>'); }
    if ((mm = p.match(/^\/live\/test\/test\/(\d+)\.m3u8$/))) { res.writeHead(302, { Location: HLS_BASE + VARIANT }); return res.end(); }
    if (p === '/live/test/test/1005.ts') { console.log('OPEN 1005', Date.now()); res.writeHead(200, { 'Content-Type': 'video/mp2t' }); req.on('close', () => console.log('CLOSE 1005', Date.now())); return; }   // hangs: never sends data
    if ((mm = p.match(/^\/live\/test\/test\/(\d+)\.ts$/))) {
      const cid = mm[1]; console.log('OPEN', cid, Date.now()); req.on('close', () => console.log('CLOSE', cid, Date.now()));
      if (+mm[1] === 1003) { res.writeHead(404); return res.end(); } // a dead channel to test fallback
      const list = await segments();
      res.writeHead(200, { 'Content-Type': 'video/mp2t' });
      let alive = true; req.on('close', () => { alive = false; });
      for (let loop = 0; alive && loop < 50; loop++) for (const s of list) {
        if (!alive) break;
        const buf = segCache[s] || (segCache[s] = await get(s));
        res.write(buf);
        await new Promise(r => setTimeout(r, 9000));   // ~segment duration pacing (10s segments)
      }
      return res.end();
    }
    // ---- sahte OpenSubtitles API (NOVA_OS_BASE=http://127.0.0.1:8099/os/api/v1 ile kullanılır)
    if (p.startsWith('/os/')) {
      if (p !== '/os/file' && !req.headers['api-key']) { res.writeHead(401, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ message: 'You cannot consume this service' })); }
      if (p === '/os/api/v1/infos/languages') return json({ data: [{ language_code: 'tr', language_name: 'Turkish' }] });
      if (p === '/os/api/v1/subtitles') {
        console.log('[os] search', u.search);
        const mk = (id, rel, dl, extra = {}) => ({ id: String(id), type: 'subtitle', attributes: { language: 'tr', download_count: dl, hearing_impaired: false, ai_translated: false, machine_translated: false, from_trusted: false, release: rel, fps: 23.976, files: [{ file_id: id, file_name: rel + '.srt' }], ...extra } });
        return json({ total_count: 3, data: [mk(7001, 'Mock.Movie.2010.1080p.WEB-DL', 12000), mk(7002, 'Mock.Movie.2010.720p.BluRay', 800), mk(7003, 'Mock.Movie.2010.AI', 50000, { ai_translated: true })] });
      }
      if (p === '/os/api/v1/download' && req.method === 'POST') {
        let b = ''; for await (const c of req) b += c;
        const id = JSON.parse(b || '{}').file_id;
        return json({ link: `http://127.0.0.1:${PORT}/os/file?id=${id}`, file_name: id + '.srt', requests: 1, remaining: 4, message: '', reset_time: '23 hours', reset_time_utc: '' });
      }
      if (p === '/os/file') { const f = process.env.MOCK_SUB_FILE; if (!f) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': 'application/x-subrip' }); return res.end(require('fs').readFileSync(f)); }
    }
    // MOCK_MOVIE_FILE: filmleri yerel bir mp4 dosyasından (Range destekli) sun
    if (/^\/(movie|series)\//.test(p) && process.env.MOCK_MOVIE_FILE) {
      const fs = require('fs'); const f = process.env.MOCK_MOVIE_FILE; const size = fs.statSync(f).size;
      const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
      if (m) { const a = m[1] ? +m[1] : 0, b = m[2] ? +m[2] : size - 1; res.writeHead(206, { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${a}-${b}/${size}`, 'Content-Length': b - a + 1 }); return fs.createReadStream(f, { start: a, end: b }).pipe(res); }
      res.writeHead(200, { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': size }); return fs.createReadStream(f).pipe(res);
    }
    if (/^\/(movie|series|timeshift)\//.test(p)) { res.writeHead(302, { Location: MP4 }); return res.end(); }
    res.writeHead(404); res.end('not found');
  } catch (e) { console.error(e); res.writeHead(500); res.end(String(e)); }
}).listen(PORT, '127.0.0.1', () => console.log('mock xtream on', PORT));
