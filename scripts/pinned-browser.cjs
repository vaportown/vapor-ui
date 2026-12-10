// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

const installedChrome = /(?:^|[/\\])Applications[/\\](?:Google Chrome|Chromium)\.app(?:[/\\]|$)/i;

// Playwright 1.65.1 supplies this switch itself. Replace it with its union,
// rather than appending a second --disable-features switch (last one wins).
const playwrightDisabledFeatures = [
  'AvoidUnnecessaryBeforeUnloadCheckSync', 'DestroyProfileOnBrowserClose',
  'HttpsUpgrades', 'HttpsFirstBalancedModeAutoEnable', 'LensOverlay', 'MediaRouter',
  'PaintHolding', 'ThirdPartyStoragePartitioning', 'AvoidCorsURLLoaderRestartOnRedirect',
  'TcpPortRandomizationWin', 'OptimizationHints', 'NetworkTimeServiceQuerying',
  'AimEnabled', 'PreconnectToSearch', 'msForceBrowserSignIn',
  'msEdgeUpdateLaunchServicesPreferredVersion',
];
const defaultDisabledFeatures = `--disable-features=${playwrightDisabledFeatures.join(',')}`;
function pinnedChromiumLaunchOptions() {
  assert.equal(require('playwright-core/package.json').version, '1.65.1',
    'Review the merged Chromium switches when updating Playwright.');
  return {
    ignoreDefaultArgs: [defaultDisabledFeatures],
    args: ['--mute-audio', `--disable-features=${[...new Set([...playwrightDisabledFeatures, 'PaintHolding', 'MacAppCodeSignClone'])].join(',')}`, '--enable-automation'],
  };
}

async function resolvePinnedBrowserPath(candidate, revisions) {
  assert.doesNotMatch(candidate, installedChrome, 'Installed system Chrome cannot run this journey.');
  const executable = await fs.realpath(candidate).catch(error => {
    throw new Error('Provision the pinned browser with npx --no-install playwright-core install chromium.', { cause: error });
  });
  assert.doesNotMatch(executable, installedChrome, 'Installed system Chrome cannot run this journey.');
  assert.ok(revisions.some(revision => executable.split(path.sep).includes(`chromium-${revision}`)),
    `Browser is outside the pinned Playwright revision: ${executable}`);
  return executable;
}

module.exports = { resolvePinnedBrowserPath, pinnedChromiumLaunchOptions };
