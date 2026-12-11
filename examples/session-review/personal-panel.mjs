// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {projectSessions, terminalText} from '../../web/session-projection.mjs';
import {frames} from './frames.mjs';
import {firstRelease, activityRelease} from './releases.mjs';
import {openPanelStore, installRelease, replaceEdits, restoreEdition, readPanel} from './panel-store.mjs';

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
} finally {
  db.close();
  rmSync(directory, {recursive: true, force: true});
}
