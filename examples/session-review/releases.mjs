// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
import fixture from '../../fixtures/session-view.json' with {type: 'json'};

export const firstRelease = fixture;
export const activityRelease = {
  ...fixture, revision: 2, title: 'Session activity',
  columns: fixture.columns.map(column => column.id === 'session-status'
    ? {...column, label: 'Activity'} : column),
};
