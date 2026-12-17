// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
import {firstRelease as fixture, activityRelease} from './releases.mjs';
import {applyViewEdits, parseView, rebaseView, reviewColumnOrder, reviewedColumnBatch, reviewFuelPresentation, fuelPresentationApplies} from '../../web/view-document.mjs';
import {prepareSelectionReceipts, projectSessions, selectionTarget, terminalText} from '../../web/session-projection.mjs';
import {frames} from './frames.mjs';
import {mountSessionGrid} from '../../web/session-grid.mjs';
import {fuelReader} from '../../web/fuel-view.mjs';
import {mountFuelPanel} from '../../web/fuel-panel.mjs';
import {fuelSource, fuelSeries} from './fuel-fixture.mjs';

const el = id => document.getElementById(id);
const board = el('board');
let base = parseView(fixture);
let batch = {viewId: base.id, baseRevision: base.revision, edits: []};
let view = base;
let frame = 0;
let projected;
let archive;
let selected = new Map();
const notes = [];
const layouts = new Map();
const fork = new URL(location.href).searchParams.get('fork') ?? 'desk';
if (!/^[a-z][a-z0-9-]{0,63}$/.test(fork)) throw new Error('Invalid example fork');
const instanceId = 'session-review.' + fork;
const notesKey = 'vapor.session-review.notes.v1.' + instanceId;
const storeLimit = 512 * 1024;
const maxNoteTargets = 48;
let saving = false;
let generation = 0;
let fuelPanel, fuelReview, orderReview;
const fuelScope = () => ({instance: instanceId, publisher: 'example.team', generation});
const sampleFuel = fuelReader(fuelSource, purpose => purpose === 'display'
    ? {...fuelSource, purpose, wire: JSON.stringify(fuelSeries)} : null);
let drag;
const key = target => target.ref + '#' + target.columnId;
const cellElements = () => [...board.querySelectorAll('td')];
const cellTarget = (cell, range) => selectionTarget(projected, archive?.frame ?? frame, cell.dataset.ref, cell.dataset.column, range);

// The containing row and table come from the same visible projection as the cells.
function parentSelection() {
  if (!selected.size) return null;
  const targets = [...selected.values()];
  const first = targets[0];
  if (targets.length === 1 && first.quote) return 'cell';
  const wholeCells = targets.every(target => !target.quote);
  if (targets.every(target => target.ref === first.ref) &&
      (!wholeCells || targets.length < projected.view.columns.length)) return 'row';
  if (!wholeCells || targets.length < projected.rows.length * projected.view.columns.length) return 'table';
  return null;
}

function showSelection() {
  for (const cell of cellElements()) {
    const included = selected.has(cell.dataset.ref + '#' + cell.dataset.column);
    cell.toggleAttribute('data-selected', included);
    cell.setAttribute('aria-selected', String(included));
  }
  const summary = [...selected.values()].map(target =>
    target.ref + ' / ' + target.columnId + (target.quote ? ' · “' + target.quote.exact + '”' : ''));
  el('target').textContent = summary.join(' · ') || 'Select a cell.';
  const parent = parentSelection();
  const expand = el('expand-selection');
  expand.disabled = !parent;
  expand.textContent = parent ? 'Select ' + parent : 'Expand selection';
  if (selected.size > maxNoteTargets) el('target').append(' · Select up to ' + maxNoteTargets + ' cells to save a note.');
  el('save').disabled = saving || !selected.size || selected.size > maxNoteTargets || notes.length >= 100;
}

function selectCell(cell, additive, range) {
  const target = cellTarget(cell, range);
  const existing = selected.has(key(target));
  if (!additive) selected.clear();
  if (additive && existing) selected.delete(key(target));
  else selected.set(key(target), target);
  showSelection();
}

el('expand-selection').onclick = () => {
  const parent = parentSelection();
  if (!parent) return;
  const first = selected.values().next().value;
  const shownFrame = archive?.frame ?? frame;
  selected.clear();
  for (const row of projected.rows) {
    if (parent !== 'table' && row.ref !== first.ref) continue;
    for (const cell of row.cells) {
      if (parent === 'cell' && cell.id !== first.columnId) continue;
      const target = selectionTarget(projected, shownFrame, row.ref, cell.id);
      selected.set(key(target), target);
    }
  }
  // Supersede the browser's partial text highlight with the promoted selection.
  window.getSelection()?.removeAllRanges();
  showSelection();
  if (el('expand-selection').disabled) board.querySelector('td[data-selected]')?.focus();
};

function render(preserveCellPosition = false) {
  // A presentation-only edit can move the focused cell without changing its
  // admitted frame. Source changes take the normal remount path.
  const previousCell = preserveCellPosition === true ? board.querySelector('td[tabindex="0"]') : null;
  const hadFocus = previousCell === document.activeElement;
  const scroll = preserveCellPosition === true ? [board.scrollLeft, board.scrollTop, window.scrollX, window.scrollY] : null;
  generation++;
  if (fuelPanel) { fuelPanel.update(); return; }
  const shownFrame = archive?.frame ?? frame;
  projected = archive?.projection ?? projectSessions(view, frames[shownFrame].rows);
  const shownView = projected.view;
  el('archive').hidden = !archive;
  for (const id of ['rename', 'reset', 'column', 'label', 'frame']) el(id).disabled = !!archive;
  el('frame').value = shownFrame;
  const table = document.createElement('table');
  table.setAttribute('aria-labelledby', 'panel-title');
  table.setAttribute('aria-describedby', 'grid-help');
  const headings = table.createTHead().insertRow();
  const previous = el('column').value;
  el('column').replaceChildren();
  for (const column of shownView.columns) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = column.label;
    headings.append(th);
    el('column').add(new Option(column.label, column.id));
  }
  if (shownView.columns.some(c => c.id === previous)) el('column').value = previous;
  const body = table.createTBody();
  for (const row of projected.rows) {
    const tr = body.insertRow();
    for (const cell of row.cells) {
      const td = tr.insertCell();
      td.dataset.ref = row.ref;
      td.dataset.column = cell.id;
      td.textContent = cell.text;
    }
  }
  mountSessionGrid(table, previousCell?.dataset, selectCell);
  board.replaceChildren(table);
  const entry = table.querySelector('td[tabindex="0"]');
  el('browse').disabled = !entry;
  if (hadFocus) entry?.focus({preventScroll: true});
  el('panel-title').textContent = shownView.title;
  el('terminal').textContent = terminalText(projected);
  el('time').textContent = archive?.time ?? frames[shownFrame].time;
  el('upgrade').disabled = !!archive || base.revision > 1;
  showSelection();
  if (scroll) {
    board.scrollTo({left: scroll[0], top: scroll[1], behavior: 'instant'});
    window.scrollTo({left: scroll[2], top: scroll[3], behavior: 'instant'});
  }
}

function textRange(cell) {
  const selection = window.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return;
  const range = selection.getRangeAt(0);
  if (range.startContainer !== cell.firstChild || range.endContainer !== cell.firstChild) return;
  const text = cell.textContent;
  const before = text.slice(0, range.startOffset);
  const through = text.slice(0, range.endOffset);
  if (!before.isWellFormed() || !through.isWellFormed()) return null;
  return {start: [...before].length, end: [...through].length};
}
board.addEventListener('click', event => {
  const cell = event.target.closest('td');
  if (cell && !el('box').checked) {
    const range = textRange(cell);
    if (range === null) {
      selected.clear();
      showSelection();
      el('target').textContent = 'Select complete characters to save a passage.';
    } else selectCell(cell, event.shiftKey || el('multiple').checked, range);
  }
});

// spec[impl ui.focus.touch]
// Browsing leaves the text and note targets intact. A tap can add a second
// cell without a modifier key or a drag across the screen.
function browseCells() {
  if (!board.hidden) board.querySelector('td[tabindex="0"]')?.focus();
}
el('browse').onclick = browseCells;
el('comment').onkeydown = event => {
  if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229 || event.defaultPrevented ||
      event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || board.hidden) return;
  event.preventDefault();
  browseCells();
};
el('box').onchange = () => board.classList.toggle('box', el('box').checked);
function bounds(x, y) {
  return {left: Math.min(drag.x, x), right: Math.max(drag.x, x), top: Math.min(drag.y, y), bottom: Math.max(drag.y, y)};
}
board.onpointerdown = event => {
  if (!el('box').checked || event.button !== 0 || !event.isPrimary) return;
  drag = {x: event.clientX, y: event.clientY, additive: event.shiftKey};
  board.setPointerCapture(event.pointerId);
};
board.onpointermove = event => {
  if (!drag || !event.isPrimary) return;
  const b = bounds(event.clientX, event.clientY);
  const box = el('marquee');
  Object.assign(box.style, {left: b.left + 'px', top: b.top + 'px', width: (b.right - b.left) + 'px', height: (b.bottom - b.top) + 'px'});
  box.hidden = false;
};
board.onpointerup = event => {
  if (!drag || !event.isPrimary) return;
  const b = bounds(event.clientX, event.clientY);
  if (!drag.additive && !el('multiple').checked) selected.clear();
  for (const cell of cellElements()) {
    const rect = cell.getBoundingClientRect();
    if (rect.right <= b.left || rect.left >= b.right || rect.bottom <= b.top || rect.top >= b.bottom) continue;
    const target = cellTarget(cell);
    selected.set(key(target), target);
  }
  drag = null;
  el('marquee').hidden = true;
  showSelection();
};
board.onlostpointercapture = board.onpointercancel = () => { drag = null; el('marquee').hidden = true; };

el('frame').oninput = event => {
  frame = Number(event.target.value);
  selected.clear();
  render();
};
// Personal font choices belong to this view. Store only curated IDs, independently of its notes.
const typeKey = 'vapor.session-review.typefaces.v1';
const faces = new Map([['', 'Use theme'], ['plexSans', 'IBM Plex Sans'], ['plexSerif', 'IBM Plex Serif'], ['plexMono', 'IBM Plex Mono']]);
let savedType = {};
try {
  const stored = JSON.parse(localStorage.getItem(typeKey) || '{}');
  if (stored && typeof stored === 'object' && !Array.isArray(stored)) savedType = stored;
} catch { /* A tab may disallow local storage. */ }
const typeChoices = {};
for (const menu of document.querySelectorAll('[data-type-role]')) {
  const role = menu.dataset.typeRole;
  for (const [value, label] of faces) {
    // The terminal-text projection uses fixed-width columns.
    if (role !== 'code' || !value || value === 'plexMono') menu.add(new Option(label, value));
  }
  menu.value = faces.has(savedType[role]) ? savedType[role] : '';
  function applyType() {
    typeChoices[role] = menu.value;
    for (const pane of document.querySelectorAll('.paper')) {
      const attribute = 'data-vapor-font-' + role;
      if (menu.value) pane.setAttribute(attribute, menu.value);
      else pane.removeAttribute(attribute);
    }
  }
  applyType();
  menu.onchange = () => {
    applyType();
    try { localStorage.setItem(typeKey, JSON.stringify(typeChoices)); } catch { /* In-memory choices still work. */ }
  };
}
el('palette').onchange = event => { document.documentElement.dataset.vaporPalette = event.target.value; };
el('theme').onchange = event => { document.documentElement.dataset.vaporAppearance = event.target.value; };
el('surface').onchange = event => {
  const terminal = event.target.value === 'terminal';
  el('terminal').hidden = !terminal;
  board.hidden = terminal;
  el('box').disabled = terminal;
  el('multiple').disabled = terminal;
  el('browse').hidden = terminal;
  el('grid-help').hidden = terminal;
  selected.clear();
  showSelection();
};

function contextFor(projection, index) {
  // These IDs come from this application's registered panel and authorized frame source.
  return prepareSelectionReceipts(projection, {instanceId, sourceId: 'demo.session-history',
    snapshotId: frames[index].id, frame: index});
}

async function reopen(note) {
  if (!Number.isSafeInteger(note?.frame) || !frames[note.frame] || typeof note.comment !== 'string' ||
      note.comment.length > 512 || !Array.isArray(note.targets) || !note.targets.length || note.targets.length > maxNoteTargets) return null;
  const layout = layouts.get(note.targets[0]?.viewDigest);
  if (!layout) return null;
  try {
    const source = frames[note.frame];
    const projection = projectSessions(layout, source.rows);
    const context = await contextFor(projection, note.frame);
    const targets = await Promise.all(note.targets.map(receipt => context.resolve(receipt)));
    if (source !== frames[note.frame] || targets.some(t => !t) || new Set(targets.map(key)).size !== targets.length) return null;
    return {frame:note.frame, time:source.time, projection, targets, comment:note.comment};
  } catch {
    // The current source may no longer supply the columns of this historical layout.
    return null;
  }
}

async function restoreNotes() {
  try {
    const stored = sessionStorage.getItem(notesKey);
    if (!stored || stored.length > storeLimit) return;
    const {views, entries} = JSON.parse(stored);
    if (!Array.isArray(views) || views.length > 100 || !Array.isArray(entries) || entries.length > 100) return;
    for (const pair of views) {
      if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string' || !/^[0-9a-f]{64}$/.test(pair[0])) continue;
      try { layouts.set(pair[0], parseView(pair[1])); } catch { /* Unavailable authored layout. */ }
    }
    for (const entry of entries) {
      const note = await reopen(entry);
      if (note) notes.push({frame:note.frame, targets:note.targets, comment:note.comment});
    }
    const retained = new Set(notes.map(note => note.targets[0].viewDigest));
    for (const digest of layouts.keys()) if (!retained.has(digest)) layouts.delete(digest);
    if (notes.length < entries.length) el('note-status').textContent = 'Some saved sources are unavailable.';
  } catch { el('note-status').textContent = 'Saved notes are unavailable in this tab.'; }
}

function drawNotes() {
  const filter = el('search').value.toLowerCase();
  const list = el('notes');
  list.replaceChildren();
  for (const note of notes) {
    const description = note.targets.map(t => t.ref + ' / ' + t.columnId + (t.quote ? ' “' + t.quote.exact + '”' : '')).join(', ');
    const text = frames[note.frame].time + ' · ' + description + (note.comment ? ' — ' + note.comment : '');
    if (!text.toLowerCase().includes(filter)) continue;
    const li = document.createElement('li');
    li.textContent = text + ' ';
    const button = document.createElement('button');
    button.textContent = 'Show source';
    button.onclick = async () => {
      const request = ++generation;
      const fresh = await reopen(note);
      if (request !== generation) return;
      if (!fresh) {
        notes.splice(notes.indexOf(note), 1);
        drawNotes();
        el('note-status').textContent = 'This source no longer matches the saved selection.';
        return;
      }
      archive = fresh;
      el('note-status').textContent = '';
      el('surface').value = 'table';
      el('surface').onchange({target: el('surface')});
      selected = new Map(fresh.targets.map(t => [key(t), t]));
      render();
      board.querySelector('td[data-selected]')?.focus();
    };
    li.append(button);
    list.append(li);
  }
}
el('save').onclick = async () => {
  if (saving || !selected.size || selected.size > maxNoteTargets || notes.length >= 100) return;
  const index = archive?.frame ?? frame;
  const projection = projected;
  const selection = [...selected.values()];
  const comment = el('comment').value.trim();
  const request = generation;
  saving = true;
  showSelection();
  try {
    const context = await contextFor(projection, index);
    if (request !== generation) return;
    const targets = await Promise.all(selection.map(t => context.capture(t.ref, t.columnId, t.quote)));
    if (request !== generation) return;
    const note = {frame:index, targets, comment};
    layouts.set(targets[0].viewDigest, projection.view);
    notes.unshift(note);
    const stored = JSON.stringify({views:[...layouts], entries:notes.map(({frame, targets, comment}) => ({frame, targets, comment}))});
    try {
      if (stored.length > storeLimit) throw new RangeError();
      sessionStorage.setItem(notesKey, stored);
      el('note-status').textContent = 'Saved in this tab.';
    } catch {
      el('note-status').textContent = 'Saved for this page. Tab storage is unavailable or full.';
    }
    if (el('comment').value.trim() === comment) el('comment').value = '';
    drawNotes();
  } catch {
    el('note-status').textContent = 'This selection could not be verified.';
  } finally {
    saving = false;
    showSelection();
  }
};
el('search').oninput = drawNotes;
el('return').onclick = () => {
  archive = undefined;
  selected.clear();
  render();
  el('frame').focus();
};
el('rename').onclick = () => {
  const edit = {op: 'renameColumn', id: el('column').value, label: el('label').value.trim()};
  const next = {...batch, edits: [...batch.edits.filter(e => e.id !== edit.id), edit]};
  try {
    view = applyViewEdits(base, next);
    batch = next;
    selected.clear();
    el('update').textContent = 'Personal heading saved for this preview.';
    render();
  } catch (err) {
    el('update').textContent = err.message;
  }
};
el('upgrade').onclick = () => {
  const result = rebaseView(base, activityRelease, batch);
  if (result.disposition === 'conflict') {
    el('update').textContent = 'Update needs review. Your current panel is still active. Conflicts: ' +
      result.conflicts.map(c => c.id + ' / ' + c.field).join(', ');
    return;
  }
  view = result.view;
  base = parseView(activityRelease);
  batch = result.batch;
  selected.clear();
  el('update').textContent = 'Revision 2 applied. Compatible personal edits were kept.';
  render();
};
el('reset').onclick = () => {
  batch = {viewId: base.id, baseRevision: base.revision, edits: []};
  view = base;
  selected.clear();
  el('update').textContent = 'Restored the current shipped headings.';
  render();
};
el('fuel-proposal').value = '```vapor-view-edit\n{"viewId":"sessions","baseRevision":1,"edits":[{"op":"showFuelWindow"}]}\n```';
el('fuel-proposal').oninput = () => { orderReview = fuelReview = null; el('apply-fuel').hidden = true; };
el('review-fuel').onclick = () => {
  fuelReview = archive || fuelPanel ? null : reviewFuelPresentation(view, fuelScope(), el('fuel-proposal').value);
  orderReview = archive || fuelPanel ? null : reviewColumnOrder(view, fuelScope(), el('fuel-proposal').value);
  el('apply-fuel').hidden = !(fuelReview || orderReview);
  el('apply-fuel').textContent = orderReview ? 'Apply column order' : 'Apply Fuel chart';
  if (orderReview) {
    el('fuel-review-status').textContent = orderReview.ids.map(id =>
      view.columns.find(column => column.id === id).label).join(' → ');
    return;
  }
  el('fuel-review-status').textContent = fuelReview
    ? 'Show the reviewed UTC Fuel chart here. Your personal table headings are preserved.'
    : 'This edit does not apply to the current table.';
};
el('apply-fuel').onclick = () => {
  if (orderReview) {
    const candidate = reviewedColumnBatch(orderReview, base, batch, fuelScope());
    orderReview = null;
    el('apply-fuel').hidden = true;
    if (!candidate || archive || fuelPanel) {
      el('fuel-review-status').textContent = 'This review has expired.';
      return;
    }
    batch = candidate;
    view = applyViewEdits(base, batch);
    render(true);
    el('fuel-review-status').textContent = 'Column order applied.';
    if (document.activeElement === document.body) el('review-fuel').focus({preventScroll:true});
    return;
  }
  if (!fuelPresentationApplies(fuelReview, view, fuelScope())) {
    el('fuel-review-status').textContent = 'The table changed. Review the edit again.';
    el('apply-fuel').hidden = true;
    return;
  }
  selected.clear();
  board.replaceChildren();
  el('terminal').textContent = '';
  generation++;
  el('table-view').hidden = true;
  el('selection-tools').hidden = true;
  el('fuel-view').hidden = false;
  el('return-table').hidden = false;
  for (const id of ['rename','reset','column','label','upgrade','surface','fuel-proposal','review-fuel']) el(id).disabled = true;
  el('apply-fuel').hidden = true;
  el('fuel-review-status').textContent = 'Fuel chart applied.';
  fuelPanel = mountFuelPanel(el('fuel-view'), sampleFuel);
  el('return-table').focus();
};
el('return-table').onclick = () => {
  fuelPanel?.close();
  fuelPanel = fuelReview = null;
  el('fuel-view').hidden = el('return-table').hidden = true;
  el('table-view').hidden = el('selection-tools').hidden = false;
  for (const id of ['upgrade','surface','fuel-proposal','review-fuel']) el(id).disabled = false;
  el('fuel-review-status').textContent = 'Personal table restored.';
  render();
  el('review-fuel').focus();
};
await restoreNotes();
drawNotes();
render();
