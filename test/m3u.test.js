'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseM3U, detectXtream } = require('../src/main/m3u');

test('sorts entries into live, movies and series', () => {
  const r = parseM3U([
    '#EXTM3U url-tvg="http://example.com/guide.xml"',
    '#EXTINF:-1 tvg-id="one.tr" tvg-logo="http://example.com/1.png" group-title="News",Channel One',
    'http://example.com/live/u/p/1.ts',
    '#EXTINF:-1 group-title="Films",Some Film (2010)',
    'http://example.com/movie/u/p/2.mp4',
    '#EXTINF:-1 group-title="Shows",Some Show S01E02',
    'http://example.com/series/u/p/4.mkv',
    '#EXTINF:-1 group-title="Shows",Some Show S01E01',
    'http://example.com/series/u/p/3.mkv'
  ].join('\r\n'));
  assert.equal(r.epgUrl, 'http://example.com/guide.xml');
  assert.equal(r.live.items.length, 1);
  assert.equal(r.live.items[0].name, 'Channel One');
  assert.equal(r.live.items[0].epgId, 'one.tr');
  assert.equal(r.movies.items[0].year, 2010);
  assert.equal(r.series.items.length, 1);
  assert.equal(r.series.items[0].name, 'Some Show');
  assert.deepEqual(r.series.items[0].episodes.map(e => e.episode), [1, 2]);
});

test('keeps commas inside quoted attributes out of the title', () => {
  const r = parseM3U('#EXTM3U\n#EXTINF:-1 tvg-name="a, b" group-title="x, y",Real, Name\nhttp://example.com/1');
  assert.equal(r.live.items[0].name, 'Real, Name');
  assert.equal(r.live.items[0].cat, 'x, y');
});

test('options apply only to the next entry', () => {
  const r = parseM3U('#EXTM3U\n#EXTINF:-1,A\n#EXTVLCOPT:http-user-agent=Agent/1\nhttp://example.com/1\n#EXTINF:-1,B\nhttp://example.com/2');
  assert.equal(r.live.items[0].ua, 'Agent/1');
  assert.equal(r.live.items[1].ua, '');
});

test('limits very long titles and accepts an empty playlist', () => {
  const r = parseM3U('#EXTM3U\n#EXTINF:-1,' + 'a'.repeat(5000) + '\nhttp://example.com/1');
  assert.equal(r.live.items[0].name.length, 300);
  assert.equal(parseM3U('').live.items.length, 0);
});

test('detects an Xtream account in a playlist link', () => {
  assert.deepEqual(detectXtream('http://example.com:8080/get.php?username=u&password=p&type=m3u_plus&output=mpegts'),
    { server: 'http://example.com:8080', username: 'u', password: 'p', output: 'mpegts' });
  assert.equal(detectXtream('http://example.com/list.m3u'), null);
  assert.equal(detectXtream('not a link'), null);
});
