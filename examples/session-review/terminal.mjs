// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
import view from '../../fixtures/session-view.json' with {type: 'json'};
import {projectSessions, terminalText} from '../../web/session-projection.mjs';
import {frames} from './frames.mjs';
import {fuelReader} from '../../web/fuel-view.mjs';
import {fuelSource, fuelSeries} from './fuel-fixture.mjs';

const index = Number(process.argv[2] ?? 0);
if (process.argv[2] === '--fuel') {
  const reader = fuelReader(fuelSource, purpose => purpose === 'display'
    ? {...fuelSource, purpose, wire: JSON.stringify(fuelSeries)} : null);
  console.log(reader.text());
} else if (!Number.isInteger(index) || !frames[index]) {
  console.error('Choose a snapshot from 0 to ' + (frames.length - 1));
  process.exitCode = 1;
} else {
  console.log(terminalText(projectSessions(view, frames[index].rows)));
}
