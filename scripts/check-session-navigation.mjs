// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

import assert from 'node:assert/strict';
import {join} from 'node:path';

async function capture(page, file) {
  const folder = process.env.VLINT_WALK_DIR;
  if (folder) await page.screenshot({path: join(folder, file), animations: 'disabled'});
}

async function focusAt(page, ref, column) {
  const entry = page.locator('#board td[tabindex="0"]');
  assert.equal(await entry.count(), 1);
  assert.deepEqual(await entry.evaluate(cell => [
    cell === document.activeElement, cell.dataset.ref, cell.dataset.column
  ]), [true, 'session/' + ref, 'session-' + column]);
}

// spec[verify ui.focus.navigation]
export async function checkSessionNavigation(openPage) {
  const page = await openPage({viewport: {width: 1080, height: 820}});
  const grid = page.getByRole('grid', {name: 'Sessions'});
  const selected = grid.getByRole('gridcell', {selected: true});
  const key = input => page.keyboard.press(input);
  assert.equal(await grid.getByRole('gridcell').count(), 9);
  await page.locator('#palette').focus();
  await key('Tab');
  await focusAt(page, 'reader', 'name');
  await key('ArrowUp');
  await key('ArrowLeft');
  await focusAt(page, 'reader', 'name');
  await key('Space');
  await key('ArrowRight');
  await key('ArrowDown');
  await focusAt(page, 'library', 'status');
  assert.deepEqual(await selected.allTextContents(), ['Chapter reader']);
  assert.equal(await page.locator('td:focus-visible').count(), 1);
  assert.equal(await selected.evaluate(cell => getComputedStyle(cell).outlineStyle), 'none');
  assert.notEqual(await selected.evaluate(cell => getComputedStyle(cell).boxShadow), 'none');
  await capture(page, '01-focus-and-selection.png');
  await key('Shift+Space');
  await page.keyboard.down('Shift');
  await page.keyboard.down('Space');
  await page.keyboard.down('Space');
  await page.keyboard.up('Space');
  await page.keyboard.up('Shift');
  assert.deepEqual(await selected.allTextContents(), ['Chapter reader']);
  await key('Enter');
  assert.deepEqual(await selected.allTextContents(), ['Ready']);
  await key('End');
  await focusAt(page, 'library', 'project');
  await key('Home');
  await focusAt(page, 'library', 'name');
  await key('Control+End');
  await focusAt(page, 'diagram', 'project');
  await key('Control+Home');
  await focusAt(page, 'reader', 'name');
  await key('ArrowDown');
  await key('ArrowRight');
  await key('Tab');
  assert.equal(await page.locator('#frame:focus').count(), 1);
  await key('Shift+Tab');
  await focusAt(page, 'library', 'status');

  // An editor, a composition or a claimed event keeps its keys.
  const comment = page.locator('#comment');
  await comment.fill('Unsent note');
  await comment.evaluate(field => field.setSelectionRange(0, 0));
  await key('ArrowRight');
  assert.equal(await comment.evaluate(e => e.selectionStart), 1);
  await comment.dispatchEvent('keydown', {key: 'Escape', isComposing: true});
  assert.equal(await page.locator('#comment:focus').count(), 1);
  await key('Escape');
  await focusAt(page, 'library', 'status');
  assert.equal(await comment.inputValue(), 'Unsent note');
  const cell = page.locator('td:focus');
  await cell.dispatchEvent('keydown', {key: 'ArrowLeft', isComposing: true});
  await cell.dispatchEvent('keydown', {key: 'ArrowLeft', altKey: true});
  await cell.evaluate(td => td.addEventListener('keydown', event => event.preventDefault(), {once: true}));
  await key('ArrowRight');
  await focusAt(page, 'library', 'status');
  assert.equal(await page.locator('#notes li').count(), 0);

  await key('ArrowLeft');
  await focusAt(page, 'library', 'name');
  assert.deepEqual(await selected.allTextContents(), ['Ready']);
  await grid.evaluate(table => { table.dir = 'rtl'; });
  await key('ArrowLeft');
  await focusAt(page, 'library', 'status');
  await key('ArrowRight');
  await focusAt(page, 'library', 'name');
  await grid.evaluate(table => { table.dir = 'ltr'; });
  await key('ArrowRight');

  // A different snapshot needs a fresh selection. Keep the cell and the unsent comment.
  await key('Tab');
  await key('ArrowRight');
  assert.equal(await page.locator('#frame').inputValue(), '1');
  assert.equal(await grid.getByText('Needs you', {exact: true}).count(), 1);
  assert.equal(await selected.count(), 0);
  assert.equal(await page.locator('#save').isDisabled(), true);
  await page.locator('#browse').click();
  await focusAt(page, 'library', 'status');
  assert.equal(await comment.inputValue(), 'Unsent note');
  await key('Space');
  await key('ArrowLeft');
  await focusAt(page, 'library', 'name');
  assert.deepEqual(await selected.allTextContents(), ['Ready']);
  await grid.evaluate(table => table.scrollIntoView({block: 'center'}));
  await capture(page, '02-refresh.png');
  await page.close();

  // spec[verify ui.focus.touch]
  const phone = await openPage({viewport:{width:320, height:680}, hasTouch:true, isMobile:true});
  const cells = phone.getByRole('gridcell');
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.equal(await cells.evaluateAll(rows => rows.every(cell => {
    const {width, height} = cell.getBoundingClientRect();
    return width >= 44 && height >= 44;
  })), true);
  await cells.first().tap();
  await phone.locator('#comment').tap();
  await phone.locator('#comment').fill('Keep this note');
  await phone.locator('#browse').tap();
  await focusAt(phone, 'reader', 'name');
  await phone.getByText('Add cells by touch or click', {exact: true}).tap();
  await cells.nth(4).tap();
  assert.deepEqual(await phone.locator('td[aria-selected="true"]').allTextContents(), ['Chapter reader', 'Ready']);
  assert.equal(await phone.locator('#comment').inputValue(), 'Keep this note');
  await phone.locator('#board').evaluate(board => board.scrollIntoView({block:'center'}));
  await capture(phone, '03-touch.png');
  await phone.locator('#save').tap();
  await phone.getByRole('button', {name:'Show source'}).tap();
  await phone.locator('#archive').waitFor();
  await focusAt(phone, 'reader', 'name');
  assert.match(await phone.locator('#notes').innerText(), /Keep this note/);
  await phone.locator('#return').tap();
  assert.equal(await phone.locator('#board td[tabindex="0"]').count(), 1);
  assert.equal(await phone.locator('td[data-selected]').count(), 0);
  await phone.close();
  console.log('Session grid passed keyboard, editing, refresh, and touch checks.');
}
