// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
import assert from 'node:assert/strict';
import {cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {checkMarks, paint, readSources, readableOnTile, safePath, unsafeSvg} from '../scripts/marks.mjs';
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

test('an SVG passes only with static logo elements and local references', () => {
  assert.equal(unsafeSvg('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"><path fill="url(#a)" d="M0 0"/></svg>'), null);
  assert.equal(unsafeSvg('<svg><use xlink:href="#«r3g»"/></svg>'), null);
  assert.equal(unsafeSvg('<svg style="color: rgb(217, 119, 87);flex:none"><path fill="url(#a)" style="fill:url(#a)"/></svg>'), null);
  const refused = [
    '<svg onload="x()"/>',
    '<svg><script>x()</script></svg>',
    '<svg xmlns:h="http://www.w3.org/1999/xhtml"><h:script>x()</h:script></svg>',
    '<svg><animate/onbegin="x()"/></svg>',
    '<svg><set attributeName="href" to="javascript:x()"/></svg>',
    '<svg><style>@import "https://example.com/a.css";</style></svg>',
    '<svg><path style="fill:u\\72l(https://example.com/a)"/></svg>',
    '<svg><use href=https://example.com/a.svg#x /></svg>',
    '<svg><use xlink:href="http://example.com/a#x"/></svg>',
    '<svg><use href="&#104;ttps://example.com/a#x"/></svg>',
    '<svg><path fill="url(https://example.com/a#g)"/></svg>',
    '<svg><image href="data:image/svg+xml,x"/></svg>',
    '<!DOCTYPE svg [<!ENTITY a "b">]><svg/>',
    '<?xml-stylesheet href="https://example.com/a.css"?><svg/>',
    '<svg><![CDATA[x]]></svg>',
    '<svg><!--><img src=x onerror=alert(1)>--></svg>',
    '<svg><!---><script>alert(1)</script>--></svg>',
    '<svg><path d="<!--"/><script>alert(1)</script><path d="-->"/></svg>',
    '<svg><!-- a comment --></svg>',
    `<svg style="background-image:image-set('https://example.com/a.png' 1x)"/>`,
    '<svg style="background:image(x)"/>',
    '<svg style="background-image:url&lpar;https://example.com/a.png&rpar;"/>',
    '<svg style="background-image:image-set&lpar;&quot;https://example.com/a.png&quot; 1x&rpar;"/>',
    '<svg><path fill="url&lpar;https://example.com/a#g&rpar;" d="M0"/></svg>',
    '<svg style="background:image-set/**/(x)"/>',
    '<html><svg/></html>',
  ];
  for (const svg of refused) assert.notEqual(unsafeSvg(svg), null, svg);
});

test('a source path cannot leave its package or pinned commit', () => {
  assert.ok(safePath('icons/x.svg'));
  for (const path of ['../x.svg', 'a/../../b.svg', '/etc/x', 'a\\b.svg', 'a/%2e%2e/b.svg', 'a//b.svg', '', undefined]) {
    assert.equal(safePath(path), false, String(path));
  }
  const sources = JSON.parse(readFileSync(new URL('../marks/sources.json', import.meta.url), 'utf8'));
  sources.brands.x.source.path = '../../../evil/repo/main/x.svg';
  sources.brands.reddit.source = undefined;
  sources.brands.substack.source.fill = true;
  sources.sets.lobe.licenseUrl = `https://raw.githubusercontent.com/a/b/${'0'.repeat(40)}/../../../evil/repo/main/LICENSE`;
  const problems = readSources(JSON.stringify(sources)).problems.join('\n');
  assert.match(problems, /x: path must be a relative path/);
  assert.match(problems, /reddit: needs a source/);
  assert.match(problems, /substack: fill must be "brand"/);
  assert.match(problems, /lobe: pin licenseUrl to a file at a commit/);
});

test('an edited source pin fails the check until sync', () => {
  const dir = mkdtempSync(join(tmpdir(), 'marks-'));
  try {
    cpSync(new URL('../marks', import.meta.url), dir, {recursive: true});
    const sources = JSON.parse(readFileSync(join(dir, 'sources.json'), 'utf8'));
    sources.brands.claude.source.path = 'icons/claude.svg';
    sources.brands.t3code.source.commit = '0'.repeat(40);
    sources.sets.lobe.version = '1.108.0';
    delete sources.brands.percy.source.fill;
    sources.sets.svgl.repo = 'evil/svgl';
    sources.sets.devicon.license = 'GPL-3.0';
    writeFileSync(join(dir, 'sources.json'), JSON.stringify(sources));
    const problems = checkMarks(dir).join('\n');
    for (const id of ['claude', 't3code', 'codex', 'percy', 'ahrefs', 'zed']) assert.match(problems, new RegExp(`${id}: index.json is older`), id);
    writeFileSync(join(dir, 'LICENSES.txt'), readFileSync(join(dir, 'LICENSES.txt'), 'utf8').replace('MIT License', 'No license'));
    assert.match(checkMarks(dir).join('\n'), /LICENSES.txt changed since sync/);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('a brand color is kept only when it reads on the light tile', () => {
  assert.equal(readableOnTile('FF6719'), true);
  assert.equal(readableOnTile('3551F3'), true);
  assert.equal(readableOnTile('EEEEEE'), false);
  assert.equal(paint('<svg viewBox="0 0 24 24"><path d="M0"/></svg>', '3551F3'), '<svg fill="#3551F3" viewBox="0 0 24 24"><path d="M0"/></svg>');
  assert.equal(paint('<svg viewBox="0 0 24 24"><path d="M0"/></svg>', 'EEEEEE'), '<svg viewBox="0 0 24 24"><path d="M0"/></svg>');
  assert.throws(() => paint('<svg fill="red"/>', '3551F3'), /already has a fill/);
  assert.throws(() => paint('<svg><circle fill="red"/></svg>', '3551F3'), /already has a fill/);
  assert.equal(paint('<svg>\n<path d="M0"/></svg>', '3551F3'), '<svg fill="#3551F3">\n<path d="M0"/></svg>');
});

test('a mark is found by ID, URL, host, subdomain, or product path', () => {
  assert.equal(markFor(index, 'linkedin').id, 'linkedin');
  assert.equal(markFor(index, 'https://www.linkedin.com/feed/').id, 'linkedin');
  assert.equal(markFor(index, 'web.whatsapp.com').id, 'whatsapp');
  assert.equal(markFor(index, 'https://news.ycombinator.com/item?id=1').id, 'hackernews');
  assert.equal(markFor(index, 'github.com/features/copilot/plans').id, 'githubcopilot');
  assert.equal(markFor(index, 'github.com/vaportown').id, 'github');
  assert.equal(markFor(index, 'https://github.com/steipete/CodexBar').id, 'codexbar');
  assert.equal(markFor(index, 'https://GITHUB.COM/Features/Copilot').id, 'githubcopilot');
  assert.equal(markFor(index, 'notgithub.com'), null);
  assert.equal(markFor(index, 'example.com'), null);
  assert.equal(markFor(index, ''), null);
});
