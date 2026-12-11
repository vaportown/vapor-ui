// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {projectSessions, terminalText} from '../../web/session-projection.mjs';
import {frames} from './frames.mjs';
import {reviewFuelPresentation} from '../../web/view-document.mjs';
import {fuelReader} from '../../web/fuel-view.mjs';
import {fuelSource, fuelSeries} from './fuel-fixture.mjs';
import {firstRelease, activityRelease} from './releases.mjs';
import {openPanelStore, installRelease, replaceEdits, restoreEdition, readPanel, applyFuelPresentation, showPersonalTable} from './panel-store.mjs';

const directory = mkdtempSync(join(tmpdir(), 'vapor-personal-panel-'));
const path = join(directory, 'panels.sqlite');
const desk = {instance: 'session-review.desk', publisher: 'example.team'};
const studio = {...desk, instance: 'session-review.studio'};
let db = openPanelStore(path);
try {
  for (const [scope, id, label] of [[desk, 'session-name', 'Conversation'], [studio, 'session-status', 'State']]) {
    const installed = installRelease(db, scope, 0, firstRelease);
    replaceEdits(db, scope, installed.generation, {
      viewId: firstRelease.id, baseRevision: firstRelease.revision, edits: [{op: 'renameColumn', id, label}],
    });
    const before = readPanel(db, scope);
    const updated = installRelease(db, scope, before.generation, activityRelease);
    console.log(scope.instance, updated, '\n' + terminalText(projectSessions(readPanel(db, scope).view, frames[1].rows)));
  }
  db.close();
  db = openPanelStore(path);
  const updated = readPanel(db, desk);
  const restored = restoreEdition(db, desk, updated.generation, 2);
  console.log('Reopened desktop and restored its personal revision 1 under generation', restored.generation);
  console.log('An editor from before the update tries again:', installRelease(db, desk, 2, activityRelease));
  const table = readPanel(db, desk);
  const message = '```vapor-view-edit\n' + JSON.stringify({viewId:'sessions', baseRevision:table.base.revision, edits:[{op:'showFuelWindow'}]}) + '\n```';
  const reviewed = reviewFuelPresentation(table.view, {...desk, generation:table.generation}, message);
  const chosen = applyFuelPresentation(db, desk, reviewed);
  db.close();
  db = openPanelStore(path);
  if (readPanel(db, desk).presentation === 'fuel.window') {
    const reader = fuelReader(fuelSource, purpose => purpose === 'display'
    ? {...fuelSource, purpose, wire: JSON.stringify(fuelSeries)} : null);
    console.log(reader.text());
  }
  showPersonalTable(db, desk, chosen.generation);
  console.log('Restored personal table:', readPanel(db, desk).view.columns.map(column => column.label).join(', '));
} finally {
  db.close();
  rmSync(directory, {recursive: true, force: true});
}
