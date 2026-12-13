'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { stubElectron } = require('./helpers');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ea-player-test-'));
stubElectron({ app: { getPath: () => dir } });
const log = require('../src/main/log');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('never writes account details from stream addresses', () => {
  log.init();
  log.error('player', 'failed http://example.com/myuser/mypass/1.ts');
  log.error('player', 'failed', { url: 'https://example.com/live/myuser/mypass/1.m3u8?token=mytoken' });
  log.info('net', 'GET /get.php?username=myuser&password=mypass');
  const out = fs.readFileSync(log.file(), 'utf8');
  assert.doesNotMatch(out, /myuser|mypass|mytoken|example\.com/);
  assert.match(out, /http:\/\/\*\*\*\/\*\*\*\.ts/);
});

test('masks known secrets, also when URL-encoded', () => {
  log.setSecrets(['p@ss word']);
  log.info('x', 'plain p@ss word encoded p%40ss%20word');
  assert.doesNotMatch(fs.readFileSync(log.file(), 'utf8'), /p@ss word|p%40ss%20word/);
});

test('cleans lines written by older versions', () => {
  fs.appendFileSync(log.file(), 'old http://example.com/olduser/oldpass/9.ts\n');
  log.scrub();
  assert.doesNotMatch(fs.readFileSync(log.file(), 'utf8'), /olduser|oldpass/);
});
