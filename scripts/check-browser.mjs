// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { chromium } from "playwright-core";
import { resolvePinnedBrowserPath, pinnedChromiumLaunchOptions } from "./pinned-browser.cjs";
import { vaporColor, vaporColors, vaporTypefaces, vaporWindow } from "../web/vapor-tokens.ts";

const require = createRequire(import.meta.url);
const manifest = JSON.parse(await readFile(join(dirname(require.resolve("playwright-core/package.json")), "browsers.json")));
const build = manifest.browsers.find(({ name }) => name === "chromium");
const executablePath = await resolvePinnedBrowserPath(chromium.executablePath(), [build.revision, ...Object.values(build.revisionOverrides ?? {})]);
const css = await readFile(new URL("../web/vapor-tokens.css", import.meta.url), "utf8");
const browser = await chromium.launch({ executablePath, headless: true, ...pinnedChromiumLaunchOptions() });
try {
  console.log("Web color fixture", executablePath, browser.version());
  const context = await browser.newContext({ offline: true });
  try {
    const page = await context.newPage();
    await page.setContent('<div id="sample" style="background-color:var(--vapor-surface-panel);color:var(--vapor-ink-primary)">Fixture project</div>');
    await page.addStyleTag({ content: css });
    async function check(mode, palette = "vapor") {
      const sample = await page.locator("#sample").evaluate((el) => {
        const css = getComputedStyle(el);
        const values = Object.fromEntries(Array.from(css).filter(k=>k.startsWith("--vapor-")).map(k=>[k,css.getPropertyValue(k).trim()]));
        return { values, bg: css.backgroundColor, ink: css.color };
      });
      const expected = Object.fromEntries(Object.keys(vaporColors[mode]).map(role => [role, vaporColor(role, mode, palette)]));
      const colors = Object.fromEntries(Object.entries(expected).map(([role,c])=>["--vapor-"+role.replace(".","-"),c.hex]));
      const families = Object.fromEntries(Object.entries(vaporTypefaces).map(([id, face]) => ["--vapor-face-" + id, "'" + face.family + "', " + face.generic]));
      assert.deepEqual(sample.values, {...colors, ...families, "--vapor-font-ui":"system-ui, sans-serif",
        "--vapor-font-reading":"system-ui, sans-serif", "--vapor-font-code":"ui-monospace, monospace",
        "--vapor-window-header-height":vaporWindow.headerHeight+"px", "--vapor-window-buttons-inset":vaporWindow.buttonsInset+"px"});
      const rgb = (hex) => "rgb(" + hex.slice(1).match(/../g).map(v=>parseInt(v,16)).join(", ") + ")";
      assert.equal(sample.bg, rgb(expected["surface.panel"].hex));
      assert.equal(sample.ink, rgb(expected["ink.primary"].hex));
    }
    for (const colorScheme of ["light","dark"]) {
      for (const contrast of ["no-preference","more"]) {
        await page.emulateMedia({ colorScheme, contrast });
        await check(colorScheme+(contrast==="more"?"Contrast":""));
      }
    }
    for (const palette of ["linen", "fjord"]) {
      await page.evaluate(palette => document.documentElement.dataset.vaporPalette = palette, palette);
      for (const colorScheme of ["light", "dark"]) {
        for (const contrast of ["no-preference", "more"]) {
          await page.emulateMedia({ colorScheme, contrast });
          const mode = colorScheme + (contrast === "more" ? "Contrast" : "");
          for (const value of ["", "future-appearance"]) {
            await page.evaluate(value => document.documentElement.dataset.vaporAppearance = value, value);
            await check(mode, palette);
          }
          const override = colorScheme === "dark" ? "light" : "darkContrast";
          await page.evaluate(value => document.documentElement.dataset.vaporAppearance = value, override);
          await check(override, palette);
        }
      }
    }
    await page.evaluate(() => delete document.documentElement.dataset.vaporPalette);
    await page.evaluate(() => document.documentElement.dataset.vaporAppearance = "future-appearance");
    await check("darkContrast");
    for (const mode of Object.keys(vaporColors)) {
      await page.evaluate(mode=>document.documentElement.dataset.vaporAppearance=mode, mode);
      await check(mode);
    }
  } finally {
    await context.close();
  }
} finally {
  await browser.close();
}
