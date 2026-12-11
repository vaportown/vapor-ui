// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
import fixture from '../../fixtures/session-view.json' with {type: 'json'};
import {applyViewEdits, parseView, rebaseView} from '../../web/view-document.mjs';
import {projectSessions, selectionTarget, terminalText} from '../../web/session-projection.mjs';
import {frames} from './frames.mjs';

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
let drag;
const key = target => target.ref + '#' + target.columnId;
const cellElements = () => [...board.querySelectorAll('td')];
const cellTarget = (cell, range) => selectionTarget(projected, archive?.frame ?? frame, cell.dataset.ref, cell.dataset.column, range);

function showSelection() {
  for (const cell of cellElements()) {
    cell.toggleAttribute('data-selected', selected.has(cell.dataset.ref + '#' + cell.dataset.column));
  }
  const summary = [...selected.values()].map(target =>
    target.ref + ' / ' + target.columnId + (target.quote ? ' · “' + target.quote.exact + '”' : ''));
  el('target').textContent = summary.join(' · ') || 'Select a cell.';
  el('save').disabled = !selected.size || notes.length >= 100;
}

function selectCell(cell, additive, range) {
  const target = cellTarget(cell, range);
  const existing = selected.has(key(target));
  if (!additive) selected.clear();
  if (additive && existing) selected.delete(key(target));
  else selected.set(key(target), target);
  showSelection();
}

function render() {
  const shownFrame = archive?.frame ?? frame;
  const shownView = archive?.view ?? view;
  projected = projectSessions(shownView, frames[shownFrame].rows);
  el('archive').hidden = !archive;
  for (const id of ['rename', 'reset', 'column', 'label', 'frame']) el(id).disabled = !!archive;
  el('frame').value = shownFrame;
  const table = document.createElement('table');
  table.setAttribute('aria-labelledby', 'panel-title');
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
      td.tabIndex = 0;
      td.dataset.ref = row.ref;
      td.dataset.column = cell.id;
      td.textContent = cell.text;
    }
  }
  board.replaceChildren(table);
  el('panel-title').textContent = shownView.title;
  el('terminal').textContent = terminalText(projected);
  el('time').textContent = frames[shownFrame].time;
  el('upgrade').disabled = !!archive || base.revision > 1;
  showSelection();
}

function textRange(cell) {
  const selection = window.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return;
  const range = selection.getRangeAt(0);
  if (range.startContainer !== cell.firstChild || range.endContainer !== cell.firstChild) return;
  const text = cell.textContent;
  return {start: [...text.slice(0, range.startOffset)].length, end: [...text.slice(0, range.endOffset)].length};
}
board.addEventListener('click', event => {
  const cell = event.target.closest('td');
  if (cell && !el('box').checked) selectCell(cell, event.shiftKey, textRange(cell));
});
board.addEventListener('keydown', event => {
  if ((event.key === ' ' || event.key === 'Enter') && event.target.matches('td')) {
    event.preventDefault();
    selectCell(event.target, event.shiftKey);
  }
});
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
  if (!drag.additive) selected.clear();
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
  selected.clear();
  showSelection();
};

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
    button.onclick = () => {
      archive = note;
      el('surface').value = 'table';
      el('surface').onchange({target: el('surface')});
      selected = new Map(note.targets.map(t => [key(t), t]));
      render();
      board.querySelector('td[data-selected]')?.focus();
    };
    li.append(button);
    list.append(li);
  }
}
el('save').onclick = () => {
  if (!selected.size || notes.length >= 100) return;
  notes.unshift({frame: archive?.frame ?? frame, view: projected.view, targets: [...selected.values()], comment: el('comment').value.trim()});
  el('comment').value = '';
  drawNotes();
  showSelection();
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
  const shipped = {...fixture, revision: 2, title: 'Session activity',
    columns: fixture.columns.map(c => c.id === 'session-status' ? {...c, label: 'Activity'} : c)};
  const result = rebaseView(base, shipped, batch);
  if (result.disposition === 'conflict') {
    el('update').textContent = 'Update needs review. Your current panel is still active. Conflicts: ' +
      result.conflicts.map(c => c.id + ' / ' + c.field).join(', ');
    return;
  }
  view = result.view;
  base = parseView(shipped);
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
render();
