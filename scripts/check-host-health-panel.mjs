// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { recording } from '../examples/host-health/fixture.mjs';

export async function checkHostHealthPanel(browser) {
  const context = await browser.newContext({ viewport: { width: 375, height: 750 } });
  try {
    const page = await context.newPage(), errors = [];
    const requests = [];
    let holdReader;
    const paths = new Set([
      '/examples/host-health/index.html', '/examples/host-health/style.css', '/examples/host-health/panel.mjs',
      '/examples/host-health/fixture.mjs', '/examples/host-health/reader.mjs', '/web/vapor-tokens.css', '/web/host-health-view.mjs', '/web/bounded-view-json.mjs',
    ]);
    page.on('pageerror', err => errors.push(err.message));
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'https://fixture.invalid' || !paths.has(url.pathname)) {
        errors.push(url.href); return route.abort();
      }
      requests.push(url.pathname);
      if (url.pathname.endsWith('/reader.mjs') && holdReader) {
        const wait = holdReader;
        holdReader = null;
        await wait();
      }
      const contentType = url.pathname.endsWith('.mjs') ? 'text/javascript' : url.pathname.endsWith('.css') ? 'text/css' : 'text/html';
      return route.fulfill({ body: await readFile(new URL('..' + url.pathname, import.meta.url)), contentType });
    });
    await page.goto('https://fixture.invalid/examples/host-health/index.html');
    const cdp = await context.newCDPSession(page);
    const chartDescription = async () => {
      const { root } = await cdp.send('DOM.getDocument');
      const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#chart' });
      const { nodes } = await cdp.send('Accessibility.getPartialAXTree', { nodeId });
      return nodes.find(node => node.role.value === 'image')?.description?.value;
    };
    assert.match(await chartDescription(), /Measured range from 8 % to 83 %/);
    const jump = page.getByRole('button', {name:'Inspect largest change'});
    await jump.focus();
    await page.keyboard.press('Enter');
    assert.match(await page.locator('#details').innerText(), /Slots 3–4 · \+38 percentage points/);
    assert.equal(await page.locator('#cursor').inputValue(),'4');
    await page.locator('#metric').selectOption('battery');
    assert.equal(await jump.isEnabled(), false);
    assert.match(await chartDescription(), /All measured slots at 100 %/);
    await page.locator('#metric').selectOption('cpu');
    const cursor = page.getByRole('slider');
    await cursor.focus();
    await page.keyboard.press('Home');
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    assert.match(await page.locator('#details').innerText(), /Run web tests, Index workspace/);
    for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowRight');
    assert.match(await page.locator('#details').innerText(), /Gap · missed schedule/);
    await page.locator('#metric').selectOption('temperature');
    assert.match(await page.locator('#range').innerText(), /No measured values/);
    assert.match(await chartDescription(), /No measured values/);
    const beforeFile = new Set(requests);
    await page.locator('#file').setInputFiles({name:'measurement.ndjson',mimeType:'application/x-ndjson',buffer:Buffer.from(recording)});
    await page.getByText('Local recording', {exact:false}).waitFor();
    assert.doesNotMatch(await page.locator('#details').innerText(), /Overlapping sessions|Index workspace/);
    await page.locator('#metric').selectOption('receive');
    assert.match(await page.locator('#details').innerText(), /64 KiB\/s/);
    await page.emulateMedia({ colorScheme:'dark' });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),false);
    // Hold a real worker request open, replace its source and then deliver it.
    // The retired canvas, range, labels and session names clear immediately.
    let started, resume;
    const waiting = new Promise(resolve => { started = resolve; });
    const delivery = new Promise(resolve => { resume = resolve; });
    holdReader = () => { started(); return delivery; };
    await page.locator('#file').setInputFiles({name:'older.ndjson',mimeType:'application/x-ndjson',buffer:Buffer.from(recording)});
    await waiting;
    assert.match(await page.locator('#source').textContent(), /Reading local file/);
    assert.equal(await page.locator('#position').textContent(),'');
    for (const id of ['range','domain','high','low','gap-key','change-range']) assert.equal(await page.locator('#' + id).textContent(), '');
    assert.equal(await page.locator('#details').textContent(),'');
    await page.locator('#file').setInputFiles({name:'bad.ndjson',mimeType:'application/x-ndjson',buffer:Buffer.from('{"version":4}')});
    await page.getByText('Unable to read this recording.',{exact:false}).waitFor();
    resume();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await page.locator('#panel').isVisible(),false);
    assert.equal(await page.locator('#details').innerText(),'');
    assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length),0);
    assert.deepEqual([...new Set(requests.filter(path => !beforeFile.has(path)))], ['/examples/host-health/reader.mjs']);
    assert.equal(await page.locator('#range').textContent(), '');
    assert.equal(await page.locator('#position').textContent(), '');
    assert.equal(await page.locator('#cursor').getAttribute('max'), '1');
    assert.equal(await page.locator('#chart').evaluate(c => c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(byte => byte !== 0)), false);
    assert.deepEqual(errors,[]);
  } finally {
    await context.close();
  }
}
