// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

import {fuelText} from './fuel-view.mjs';

// Eight visible panels per document, eight bins in a viewport, 64 bins in a projection.
const mounted = new WeakMap();
const pageSize = 8;

/** The owner calls update after changes to admission or source and close on unmount. */
export function mountFuelPanel(root, reader) {
  const doc = root.ownerDocument;
  let roots = mounted.get(doc);
  if (!roots) { roots = new Map(); mounted.set(doc, roots); }
  roots.get(root)?.close();
  if (roots.size >= 8) {
    root.textContent = 'Fuel panel limit reached.';
    throw new RangeError('Fuel panel budget reached');
  }
  let offset = 0, selected = null, asText = false, closed = false;
  function element(tag, text) {
    const node = doc.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function button(label, action) {
    const node = element('button', label);
    node.type = 'button';
    node.addEventListener('click', () => { if (!closed && root.contains(node)) action(); });
    return node;
  }
  function update() {
    if (closed) return;
    const focused = root.contains(doc.activeElement) ? doc.activeElement.dataset.fuelMark : null;
    const series = reader.display();
    root.replaceChildren();
    if (!series) {
      offset = 0;
      selected = null;
      root.append(element('p', 'Fuel view unavailable.'));
      return;
    }
    const header = element('div');
    header.className = 'vapor-fuel-header';
    const heading = element('h3', 'Fuel');
    const range = element('p', (series.mode === 'saved' ? 'Saved' : 'Live') + ' · ' + series.range + ' UTC');
    range.title = series.interval + ' UTC, end exclusive';
    header.append(heading, button(asText ? 'Show chart' : 'Show text', () => {
      asText = !asText;
      update();
      root.querySelector('.vapor-fuel-header button')?.focus();
    }));
    root.append(header, range, element('strong', series.detail));
    if (selected && !series.marks.some(mark => mark.id === selected.id && mark.revision === selected.revision)) selected = null;
    if (asText) {
      const text = element('pre', fuelText(series));
      text.className = 'vapor-fuel-text';
      root.append(text);
      return;
    }
    offset = Math.min(offset, Math.floor((series.marks.length - 1) / pageSize) * pageSize);
    const list = element('ol');
    list.className = 'vapor-fuel-marks';
    list.start = offset + 1;
    for (const mark of series.marks.slice(offset, offset + pageSize)) {
      const item = element('li');
      const select = button(mark.range, () => {
        // A click on a previously drawn point cannot reopen a changed or withdrawn mark.
        selected = reader.mark(mark.id, mark.revision) ? {id: mark.id, revision: mark.revision} : null;
        update();
        root.querySelector('[aria-pressed="true"]')?.focus();
      });
      select.dataset.fuelMark = mark.id + '/' + mark.revision;
      select.setAttribute('aria-label', mark.interval + ' UTC · ' + mark.detail);
      select.title = mark.interval + ' UTC, end exclusive';
      const track = element('span');
      track.className = 'vapor-fuel-track';
      const bar = element('span');
      bar.className = 'vapor-fuel-bar';
      bar.setAttribute('aria-hidden', 'true');
      bar.style.transform = 'scaleX(' + mark.scale + ')';
      track.append(bar);
      const [amount, ...counts] = mark.detail.split(' · ');
      const value = element('strong', amount);
      const passes = element('span', counts.join(' · '));
      passes.className = 'vapor-fuel-counts';
      select.append(value, track, passes);
      const active = selected?.id === mark.id && selected.revision === mark.revision;
      select.setAttribute('aria-pressed', String(active));
      item.append(select);
      if (active) item.append(element('code', mark.id + ' / ' + mark.revision));
      list.append(item);
    }
    root.append(list);
    if (focused) {
      const restored = [...list.querySelectorAll('button')].find(node => node.dataset.fuelMark === focused);
      restored?.focus({preventScroll: true});
    }
    if (series.marks.length > pageSize) {
      const previous = button('Previous bins', () => { offset -= pageSize; update(); });
      previous.disabled = offset === 0;
      const next = button('Next bins', () => { offset += pageSize; update(); });
      next.disabled = offset + pageSize >= series.marks.length;
      root.append(previous, next);
    }
  }
  function close() {
    if (closed) return;
    closed = true;
    selected = null;
    roots.delete(root);
    root.replaceChildren();
  }
  const handle = Object.freeze({update, close});
  roots.set(root, handle);
  try { update(); } catch (error) { close(); throw error; }
  return handle;
}
