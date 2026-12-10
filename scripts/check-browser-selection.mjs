// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, symlink, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { resolvePinnedBrowserPath } from "./pinned-browser.cjs";

const temporary = await mkdtemp(join(tmpdir(), "vapor-ui-browser-"));
try {
  const fake = join(temporary, "Applications", "Google Chrome.app", "browser");
  await mkdir(join(temporary,"Applications","Google Chrome.app"), { recursive:true });
  await writeFile(fake,"fixture");
  const target = join(temporary,"chromium-123");
  await mkdir(target);
  const link = join(target,"browser");
  await symlink(fake, link);
  await assert.rejects(resolvePinnedBrowserPath(fake,["123"]), /Installed system Chrome/);
  await assert.rejects(resolvePinnedBrowserPath(link,["123"]), /Installed system Chrome/);
  await assert.rejects(resolvePinnedBrowserPath(join(target,"missing"),["123"]), /Provision/);
} finally {
  await rm(temporary,{ recursive:true, force:true });
}
