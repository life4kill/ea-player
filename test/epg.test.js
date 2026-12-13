'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { stubElectron } = require('./helpers');

let body = '';
stubElectron({ net: { fetch: async () => new Response(body) } });
const epg = require('../src/main/epg');

const stamp = ms => new Date(ms).toISOString().replace(/[-:T]/g, '').slice(0, 14);
const programme = (channel, start, stop, title, tz = '+0000') =>
  `<programme start="${stamp(start)} ${tz}" stop="${stamp(stop)} ${tz}" channel="${channel}"><title>${title}</title></programme>`;
const load = xml => { body = `<tv>${xml}</tv>`; return epg.loadXMLTV('http://example.com/guide.xml'); };
const MIN = 60000;

test('finds the current and next programme by id or channel name', async () => {
  const t = Date.now();
  const g = await load('<channel id="One.tr"><display-name>Channel One HD</display-name></channel>' +
    programme('One.tr', t + 30 * MIN, t + 60 * MIN, 'Later') + programme('One.tr', t - 30 * MIN, t + 30 * MIN, 'Tom &amp; Co'));
  for (const r of [epg.nowNext(g, 'one.TR', ''), epg.nowNext(g, '', 'Channel One')]) {
    assert.equal(r.now.title, 'Tom & Co');
    assert.equal(r.next.title, 'Later');
  }
  assert.equal(epg.schedule(g, 'one.tr', '').length, 2);
});

test('applies the time zone offset', async () => {
  const t = Date.now(), shift = 180 * MIN;
  const g = await load(programme('a', t - 10 * MIN + shift, t + 10 * MIN + shift, 'Now', '+0300'));
  assert.equal(epg.nowNext(g, 'a', '').now.title, 'Now');
});

test('channel ids cannot reach built-in object members', async () => {
  const t = Date.now();
  const g = await load(programme('__proto__', t - MIN, t + MIN, 'X') + programme('a', t - MIN, t + MIN, '&#x110000;ok'));
  assert.equal(epg.nowNext(g, 'constructor', ''), null);
  assert.equal(epg.nowNext(g, 'a', '').now.title, 'ok');
  assert.equal({}.title, undefined);
});

test('rejects files that are not XMLTV and addresses that are not http', async () => {
  body = '<html></html>';
  await assert.rejects(epg.loadXMLTV('http://example.com/x'));
  await assert.rejects(epg.loadXMLTV('file:///etc/passwd'));
});
