// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import {createRequire} from 'node:module';
import {checkSessionNavigation} from './check-session-navigation.mjs';
import {checkHostHealthPanel} from './check-host-health-panel.mjs';
import {chromium} from 'playwright-core';
import {resolvePinnedBrowserPath, pinnedChromiumLaunchOptions} from './pinned-browser.cjs';

const require = createRequire(import.meta.url);
const manifest = JSON.parse(await readFile(join(dirname(require.resolve('playwright-core/package.json')), 'browsers.json'), 'utf8'));
const build = manifest.browsers.find(entry => entry.name === 'chromium');
const executablePath = await resolvePinnedBrowserPath(chromium.executablePath(), [build.revision, ...Object.values(build.revisionOverrides ?? {})]);
const browser = await chromium.launch({executablePath, headless:true, ...pinnedChromiumLaunchOptions()});
try {
  console.log('Session grid browser', executablePath, browser.version());
  const errors = [];
  const assets = new Set([
    '/examples/session-review/index.html','/examples/session-review/panel.mjs','/examples/session-review/frames.mjs',
    '/examples/session-review/style.css','/web/view-document.mjs','/web/session-projection.mjs','/web/vapor-tokens.css','/fixtures/session-view.json',
    '/web/session-grid.mjs','/web/bounded-view-json.mjs','/web/fuel-view.mjs','/web/fuel-panel.mjs','/web/fuel-panel.css','/examples/session-review/fuel-fixture.mjs',
  ]);
  const fontPaths = ['Sans', 'Serif', 'Mono'].map(face => '/Sources/VaporUITokens/Resources/Plex/IBMPlex' + face + '-Regular.otf');
  for (const path of fontPaths) assets.add(path);
  const fontsRequested = new Set();
  let replacementName;
  async function openPage(options) {
    const page = await browser.newPage({...options, offline:true});
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'https://fixture.invalid' || !assets.has(url.pathname)) {
        errors.push('Unexpected resource ' + url.pathname);
        return route.abort();
      }
      const ext = url.pathname.split('.').pop();
      if (ext === 'otf') fontsRequested.add(url.pathname);
      let body = await readFile(new URL('..' + url.pathname,import.meta.url));
      if (replacementName && url.pathname.endsWith('/frames.mjs')) body = body.toString().replace('Chapter reader', replacementName);
      await route.fulfill({body,
        contentType:{mjs:'text/javascript',json:'application/json',css:'text/css',html:'text/html',otf:'font/otf'}[ext]});
    });
    await page.goto('https://fixture.invalid/examples/session-review/index.html');
    await page.locator('td').first().waitFor();
    return page;
  }
  await checkSessionNavigation(openPage);
  const page = await openPage({viewport:{width:420,height:900}});
  // spec[verify ui.layout.built-in]
  assert.equal(await page.locator('#rename, #upgrade, #reset, #fuel-proposal, #apply-fuel').count(), 0);
  const headings = ['Session', 'Status', 'Project'];
  assert.deepEqual(await page.locator('th').allTextContents(), headings);
  await page.emulateMedia({colorScheme:'light',contrast:'no-preference'});
  await page.locator('td').first().waitFor();
  assert.equal(fontsRequested.size, 0);
  // spec[test ui.type.weight]
  assert.equal(await page.locator('td').first().evaluate(e => getComputedStyle(e).fontWeight), '400');
  await page.getByText('Typefaces', {exact:true}).click();
  for (const [label, value] of [['Interface','plexSans'],['Reading','plexSerif'],['Code','plexMono']]) {
    await page.getByLabel(label + ' typeface', {exact:true}).selectOption(value);
  }
  await page.evaluate(() => document.fonts.ready);
  for (const [selector, family] of [['td','IBM Plex Sans'],['#comment','IBM Plex Serif'],['#time','IBM Plex Mono']]) {
    assert.ok(await page.locator(selector).first().evaluate((e, f) => getComputedStyle(e).fontFamily.includes(f) && document.fonts.check('13px "' + f + '"'), family));
  }
  assert.equal(fontsRequested.size, 3);
  assert.equal(await page.locator('header').evaluate(e => getComputedStyle(e).fontFamily.includes('IBM Plex')), false);
  await page.reload();
  assert.equal(await page.getByLabel('Reading typeface', {exact:true}).inputValue(), 'plexSerif');
  await page.getByLabel('Palette').selectOption('linen');
  assert.equal(await page.locator('.paper').first().evaluate(e => getComputedStyle(e).backgroundColor), 'rgb(255, 246, 230)');
  await page.getByLabel('Appearance').selectOption('dark');
  await page.getByLabel('Palette').selectOption('fjord');
  assert.equal(await page.locator('.paper').first().evaluate(e => getComputedStyle(e).backgroundColor), 'rgb(27, 47, 59)');
  const first = page.locator('td').first();
  await first.waitFor();
  assert.equal(await page.locator('tbody tr').count(),3);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  assert.equal(overflow,false);
  await first.focus();
  await page.keyboard.press('Space');
  await page.locator('tbody tr').first().locator('td').nth(1).focus();
  await page.keyboard.press('Shift+Space');
  assert.equal(await page.locator('[data-selected]').count(),2);
  // A real text selection anchored within the cell.
  await first.evaluate(cell => {
    const range = document.createRange();
    range.setStart(cell.firstChild,0); range.setEnd(cell.firstChild,7);
    window.getSelection().removeAllRanges(); window.getSelection().addRange(range); cell.click();
  });
  await page.locator('#comment').fill('Check chapter');
  await page.locator('#save').click();
  assert.match(await page.locator('#notes').innerText(),/“Chapter”.*Check chapter/s);
  await page.locator('#search').fill('unrelated');
  assert.equal(await page.locator('#notes li').count(),0);
  await page.locator('#search').fill('');
  await page.locator('#frame').focus(); await page.keyboard.press('ArrowRight');
  assert.match(await page.locator('#board').innerText(),/Needs you/);
  await page.getByRole('button',{name:'Show source'}).click();
  assert.equal(await page.locator('#frame').inputValue(),'0');
  await page.locator('#return').click();
  assert.equal(await page.locator('#frame').inputValue(),'1');

  await page.locator('#box').check();
  const a = await first.boundingBox();
  const b = await page.locator('tbody tr').first().locator('td').nth(1).boundingBox();
  await page.mouse.move(a.x+3,a.y+3); await page.mouse.down();
  await page.mouse.move(b.x+b.width-3,b.y+b.height-3,{steps:5}); await page.mouse.up();
  assert.equal(await page.locator('[data-selected]').count(),2);
  await page.locator('#box').uncheck();
  await page.locator('#surface').selectOption('terminal');
  assert.match(await page.locator('#terminal').innerText(),/Status: Needs you\nProject: Trail/);
  await page.getByRole('button',{name:'Show source'}).click();
  assert.equal(await page.locator('#panel-title').innerText(),'Sessions');
  assert.deepEqual(await page.locator('th').allTextContents(),headings);
  assert.equal(await page.locator('#frame').inputValue(),'0');
  assert.equal(await page.locator('#frame').isDisabled(),true);
  assert.match(await page.locator('#target').innerText(),/“Chapter”/);
  await page.locator('#return').click();
  assert.equal(await page.locator('#frame').inputValue(),'1');
  assert.equal(await page.locator('[data-selected]').count(),0);

  // Only the note and the identity of its source survive reloads. Never load a layout from storage.
  const notesKey = 'vapor.session-review.notes.v2';
  const saved = await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)), notesKey);
  assert.deepEqual(Object.keys(saved[0]).sort(), ['comment','frame','targets']);
  await page.reload();
  await page.getByRole('button',{name:'Show source'}).click();
  assert.match(await page.locator('#target').innerText(), /“Chapter”/);
  const corrupted = structuredClone(saved);
  corrupted[0].targets[0].instanceId = 'other';
  await page.evaluate(([key, entries]) => sessionStorage.setItem(key, JSON.stringify(entries)), [notesKey, corrupted]);
  await page.reload();
  await first.waitFor();
  assert.equal(await page.locator('#notes li').count(), 0);
  assert.match(await page.locator('#note-status').innerText(), /unavailable/);
  const oldKey = 'vapor.session-review.notes.v1.session-review.desk';
  const previous = JSON.stringify({views:[['0'.repeat(64),{title:'Old heading'}]], entries:saved});
  await page.evaluate(([key, previous, notesKey, entries]) => {
    sessionStorage.setItem(key, previous);
    sessionStorage.setItem(notesKey, JSON.stringify(entries));
  }, [oldKey, previous, notesKey, saved]);

  // Same source, snapshot ID and coordinates, but replaced data. The saved passage stays hidden.
  replacementName = 'A🪶読B';
  await page.reload();
  await first.waitFor();
  assert.deepEqual(await page.locator('th').allTextContents(), headings);
  assert.equal(await page.locator('#notes li').count(), 0);
  assert.match(await page.locator('#note-status').innerText(), /unavailable/);
  await first.evaluate(cell => {
    const range = document.createRange();
    range.setStart(cell.firstChild, 1); range.setEnd(cell.firstChild, 4);
    window.getSelection().removeAllRanges(); window.getSelection().addRange(range); cell.click();
  });
  await page.locator('#save').click();
  await page.locator('#notes li').waitFor();
  await page.reload();
  await page.getByRole('button',{name:'Show source'}).click();
  assert.match(await page.locator('#target').innerText(), /“🪶読”/);
  const unicode = await page.evaluate(key => JSON.parse(sessionStorage.getItem(key))[0].targets[0].quote, notesKey);
  assert.deepEqual(unicode, {start:1,end:3,exact:'🪶読',prefix:'A',suffix:'B'});
  await first.evaluate(cell => {
    const range = document.createRange();
    range.setStart(cell.firstChild, 2); range.setEnd(cell.firstChild, 4);
    window.getSelection().removeAllRanges(); window.getSelection().addRange(range); cell.click();
  });
  assert.equal(await page.locator('#save').isDisabled(),true);
  assert.equal(await page.locator('[data-selected]').count(),0);
  // A reopened passage can expand through its containing cell, row and table.
  await page.getByRole('button', {name: 'Show source'}).click();
  await page.getByRole('button', {name: 'Select cell', exact: true}).press('Enter');
  assert.equal(await page.locator('td[data-selected]').count(), 1);
  assert.doesNotMatch(await page.locator('#target').innerText(), /“/);
  await page.getByRole('button', {name: 'Select row', exact: true}).press('Enter');
  assert.deepEqual(await page.locator('td[data-selected]').evaluateAll(cells => cells.map(cell =>
    [cell.dataset.ref, cell.dataset.column])), [
    ['session/reader', 'session-name'], ['session/reader', 'session-status'], ['session/reader', 'session-project'],
  ]);
  await page.getByLabel('Comment', {exact: true}).fill('Check the entire row');
  await page.getByRole('button', {name: 'Save selection'}).click();
  await page.locator('#notes li', {hasText: 'Check the entire row'}).waitFor();
  await page.reload();
  await page.locator('#notes li', {hasText: 'Check the entire row'}).getByRole('button', {name: 'Show source'}).click();
  assert.equal(await page.locator('td[data-selected]').count(), 3);
  await page.getByRole('button', {name: 'Select table', exact: true}).click();
  assert.equal(await page.locator('td[data-selected]').count(), 9);
  assert.equal(await page.getByRole('button', {name: 'Expand selection'}).isDisabled(), true);
  assert.equal(await first.evaluate(cell => cell === document.activeElement), true);
  await page.getByRole('button', {name: 'Return to current panel'}).click();
  assert.equal(await page.locator('td[data-selected]').count(), 0);
  assert.equal(await page.evaluate(key => sessionStorage.getItem(key), oldKey), previous);
  // The sample Fuel chart is independent of session data and comments.
  await page.locator('#comment').fill('Keep this draft');
  assert.match(await page.locator('#fuel-view p').innerText(), /^Saved · /);
  await page.locator('#fuel-view .vapor-fuel-marks button').first().click();
  assert.match(await page.locator('#fuel-view code').textContent(), /^m-[a-f0-9]{32} \/ v-/);
  await page.locator('#fuel-view').getByRole('button',{name:'Show text'}).click();
  assert.match(await page.locator('#fuel-view pre').textContent(), /3 Fuel measured · 4 measured passes · 3 unpriced/);
  assert.equal(await page.locator('#comment').inputValue(), 'Keep this draft');
  assert.deepEqual(await page.locator('th').allTextContents(), headings);

  // An interrupted write must leave the comment available for a fresh selection.
  const slider = page.locator('#frame');
  await slider.press('Home');
  const status = page.locator('td[data-ref="session/reader"][data-column="session-status"]');
  assert.equal(await status.innerText(), 'Working');
  await status.click();
  const count = await page.locator('#notes li').count();
  await page.locator('#save').evaluate(save => {
    const pending = save.onclick();
    const slider = document.getElementById('frame');
    slider.stepUp();
    slider.dispatchEvent(new Event('input'));
    return pending;
  });
  assert.equal(await status.innerText(), 'Needs you');
  assert.equal(await page.locator('#notes li').count(), count);
  assert.equal(await page.locator('#comment').inputValue(), 'Keep this draft');
  await slider.press('Home');
  await status.click();
  await page.locator('#save').click();
  const note = page.locator('#notes li', {hasText:'Keep this draft'});
  await note.waitFor();
  await slider.press('ArrowRight');
  assert.equal(await status.innerText(), 'Needs you');
  await note.getByRole('button', {name:'Show source'}).click();
  await page.locator('#archive').waitFor();
  assert.equal(await status.innerText(), 'Working');
  assert.equal(await status.getAttribute('aria-selected'), 'true');
  assert.equal(await page.locator('#time').innerText(), '09:40');

  // One DOM renderer serves inline and standalone clients; authority changes clear all three.
  const journeys = await page.evaluate(async () => {
    const {fuelReader} = await import('/web/fuel-view.mjs');
    const {mountFuelPanel} = await import('/web/fuel-panel.mjs');
    const {fuelSource, fuelSeries} = await import('/examples/session-review/fuel-fixture.mjs');
    let allowed = true;
    const reader = fuelReader(fuelSource, purpose => allowed && purpose === 'display'
      ? {...fuelSource, purpose, wire: JSON.stringify(fuelSeries)} : null);
    const surfaces = ['chat', 'forum', 'panel'].map(name => {
      const root = document.createElement('section');
      root.setAttribute('aria-label',name);
      document.body.append(root);
      return {root, handle:mountFuelPanel(root,reader)};
    });
    const same = surfaces.every(surface => surface.root.textContent === surfaces[0].root.textContent);
    const first = surfaces[0].root.querySelector('li button');
    first.focus();
    first.click();
    const mark = surfaces[0].root.querySelector('code').textContent;
    allowed = false;
    for (const surface of surfaces) surface.handle.update();
    const withdrawn = surfaces.every(s => s.root.textContent === 'Fuel view unavailable.');
    for (const surface of surfaces) { surface.handle.close(); surface.root.remove(); }
    return {same,mark,withdrawn};
  });
  assert.equal(journeys.same,true);
  assert.match(journeys.mark,/^m-[a-f0-9]{32} \/ v-/);
  assert.equal(journeys.withdrawn,true);
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('Offline session panel passed selection, replay, Fuel, and terminal checks.');
  await checkHostHealthPanel(browser);
} finally {
  await browser.close();
}
