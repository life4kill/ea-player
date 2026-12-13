'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadSubs } = require('./helpers');
const { SubParse, SubText } = loadSubs();

test('reads SRT with Windows line endings', () => {
  const c = SubParse.parse('﻿1\r\n00:00:01,500 --> 00:00:03,000\r\nHello\r\n\r\n2\r\n00:01:00,000 --> 00:01:02,000\r\nWorld\r\n');
  assert.equal(c.length, 2);
  assert.equal(c[0].s, 1.5);
  assert.equal(c[0].t, 'Hello');
  assert.equal(c[1].s, 60);
});

test('reads VTT without hours', () => {
  const c = SubParse.parse('WEBVTT\n\n00:01.000 --> 00:02.500\nHello\n');
  assert.equal(c[0].s, 1);
  assert.equal(c[0].e, 2.5);
});

test('reads ASS and keeps commas in the text', () => {
  const c = SubParse.parse('[Script Info]\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:01.50,0:00:03.00,Default,,0,0,0,,{\\an8}One, two');
  assert.equal(c[0].s, 1.5);
  assert.equal(c[0].t, 'One, two');
  assert.equal(c[0].top, true);
});

test('reads MicroDVD', () => {
  const c = SubParse.parse('{24}{72}Hello|there');
  assert.equal(c[0].t, 'Hello\nthere');
});

test('drops advertising lines and sorts by time', () => {
  const c = SubParse.parse('1\n00:00:10,000 --> 00:00:12,000\nB\n\n2\n00:00:01,000 --> 00:00:03,000\nA\n\n3\n00:00:20,000 --> 00:00:22,000\nwww.example.com\n');
  assert.equal(c.map(x => x.t).join(), 'A,B');
});

test('splits long text into two lines that fit', () => {
  const lines = SubText.balance('This sentence is too long for one line, so it has to be split in two');
  assert.equal(lines.length, 2);
  for (const l of lines) assert.ok(l.length <= SubText.MAX);
});

test('removes hearing-impaired notes', () => {
  assert.equal(SubText.stripHI('[MUSIC] Hello'), 'Hello');
  assert.equal(SubText.stripHI('JOHN: Hello'), 'Hello');
});
