// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

// spec[impl ui.focus.navigation]
// A projected session table has one body and a rectangular set of leaf cells.
// Keep a single tab stop, even when the cell being read is outside the selection.
export function mountSessionGrid(table, previous, selectCell) {
  table.setAttribute('role', 'grid');
  table.setAttribute('aria-multiselectable', 'true');
  const body = table.tBodies[0];
  let current;
  for (const row of body.rows) {
    for (const cell of row.cells) {
      cell.setAttribute('role', 'gridcell');
      cell.tabIndex = -1;
      if (previous && previous.ref === cell.dataset.ref && previous.column === cell.dataset.column) current = cell;
    }
  }
  current ??= body.rows[0]?.cells[0];
  if (!current) return;
  current.tabIndex = 0;
  const owns = cell => cell.matches('td') && cell.parentElement?.parentElement === body && !cell.isContentEditable;
  body.addEventListener('focusin', ({target}) => {
    if (!owns(target) || target === current) return;
    current.tabIndex = -1;
    current = target;
    current.tabIndex = 0;
  });

  body.addEventListener('keydown', event => {
    const cell = event.target;
    if (!owns(cell) || cell !== table.ownerDocument.activeElement || event.defaultPrevented ||
        event.isComposing || event.keyCode === 229 || event.altKey || event.metaKey) return;
    if (!event.ctrlKey && (event.key === ' ' || event.key === 'Enter')) {
      event.preventDefault();
      if (!event.repeat) selectCell(cell, event.shiftKey);
      return;
    }
    if (event.shiftKey || (event.ctrlKey && event.key !== 'Home' && event.key !== 'End')) return;
    const row = cell.parentElement;
    const down = row.sectionRowIndex;
    const across = cell.cellIndex;
    let destination;
    switch (event.key) {
      case 'ArrowUp': destination = body.rows[down - 1]?.cells[across]; break;
      case 'ArrowDown': destination = body.rows[down + 1]?.cells[across]; break;
      case 'ArrowLeft':
      case 'ArrowRight': {
        const rtl = getComputedStyle(row).direction === 'rtl';
        const forward = (event.key === 'ArrowRight') !== rtl;
        destination = row.cells[across + (forward ? 1 : -1)];
        break;
      }
      case 'Home': destination = (event.ctrlKey ? body.rows[0] : row).cells[0]; break;
      case 'End': {
        const last = event.ctrlKey ? body.rows[body.rows.length - 1] : row;
        destination = last.cells[last.cells.length - 1];
        break;
      }
      default: return;
    }
    // Stay on the edge. Let Tab and Shift-Tab leave the grid normally.
    event.preventDefault();
    if (destination) {
      destination.focus({preventScroll: true});
      destination.scrollIntoView({block: 'nearest', inline: 'nearest', behavior: 'instant'});
    }
  });
}
