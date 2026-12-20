// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
import assert from 'node:assert/strict';
import {cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {checkMarks, paint, readableOnTile, unsafeSvg} from '../scripts/marks.mjs';
import {markFor} from '../web/marks.mjs';

const index = JSON.parse(readFileSync(new URL('../marks/index.json', import.meta.url), 'utf8'));

test('the shipped marks match their sources, files, and licenses', () => {
  assert.deepEqual(checkMarks(), []);
});

test('a changed, missing, or stray file fails the check', () => {
  const dir = mkdtempSync(join(tmpdir(), 'marks-'));
  try {
    cpSync(new URL('../marks', import.meta.url), dir, {recursive: true});
    writeFileSync(join(dir, 'files/x.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    rmSync(join(dir, 'files/reddit.svg'));
    writeFileSync(join(dir, 'files/extra.svg'), '<svg/>');
    const problems = checkMarks(dir).join('\n');
    assert.match(problems, /x: files\/x\.svg changed since sync/);
    assert.match(problems, /reddit: missing files\/reddit\.svg/);
    assert.match(problems, /files\/extra\.svg: not in index\.json/);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('an SVG with script or an external reference is refused', () => {
  assert.equal(unsafeSvg('<svg><path d="M0 0"/></svg>'), null);
  assert.equal(unsafeSvg('<svg><use href="#a"/></svg>'), null);
  assert.match(unsafeSvg('<svg onload="x()"/>'), /script/);
  assert.match(unsafeSvg('<svg><script>x()</script></svg>'), /script/);
  assert.match(unsafeSvg('<svg><image href="https://example.com/a.png"/></svg>'), /external/);
  assert.match(unsafeSvg('<svg style="fill:url(https://example.com/a)"/>'), /external/);
  assert.match(unsafeSvg('<html><svg/></html>'), /start/);
});

test('a brand color is kept only when it reads on the light tile', () => {
  assert.equal(readableOnTile('FF6719'), true);
  assert.equal(readableOnTile('3551F3'), true);
  assert.equal(readableOnTile('EEEEEE'), false);
  assert.equal(paint('<svg viewBox="0 0 24 24"><path d="M0"/></svg>', '3551F3'), '<svg fill="#3551F3" viewBox="0 0 24 24"><path d="M0"/></svg>');
  assert.equal(paint('<svg viewBox="0 0 24 24"><path d="M0"/></svg>', 'EEEEEE'), '<svg viewBox="0 0 24 24"><path d="M0"/></svg>');
  assert.throws(() => paint('<svg fill="red"/>', '3551F3'), /already has a fill/);
});

test('a mark is found by ID, URL, host, subdomain, or product path', () => {
  assert.equal(markFor(index, 'linkedin').id, 'linkedin');
  assert.equal(markFor(index, 'https://www.linkedin.com/feed/').id, 'linkedin');
  assert.equal(markFor(index, 'web.whatsapp.com').id, 'whatsapp');
  assert.equal(markFor(index, 'https://news.ycombinator.com/item?id=1').id, 'hackernews');
  assert.equal(markFor(index, 'github.com/features/copilot/plans').id, 'githubcopilot');
  assert.equal(markFor(index, 'github.com/vaportown').id, 'github');
  assert.equal(markFor(index, 'notgithub.com'), null);
  assert.equal(markFor(index, 'example.com'), null);
  assert.equal(markFor(index, ''), null);
});
