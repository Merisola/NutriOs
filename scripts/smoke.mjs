import { chromium } from 'playwright-core';
import { build, preview } from 'vite';
import { existsSync, readFileSync, rmSync } from 'node:fs';

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
if (!existsSync(CHROME)) {
  console.error(`Chrome not found at ${CHROME}. Set CHROME_PATH to a Chrome or Edge executable.`);
  process.exit(1);
}

let server = null;
let URL = process.env.SMOKE_URL || '';
let smokeOut = '';

const errors = [];
const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', e => errors.push('pageerror: ' + e.message));

const check = (cond, msg) => { if (!cond) throw new Error('CHECK FAILED: ' + msg); console.log('ok - ' + msg); };

try {
  if (!URL) {
    smokeOut = 'dist-smoke';
    await build({ mode: 'smoke', build: { outDir: smokeOut }, logLevel: 'warn' });
    server = await preview({ build: { outDir: smokeOut }, preview: { port: 4173, strictPort: false } });
    URL = server.resolvedUrls?.local?.[0];
    if (!URL) throw new Error('Vite preview did not expose a local URL.');
  }
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });

  check(await page.locator('#mealList').innerText().then(t => t.includes('Nothing logged')), 'seeded empty diary');
  check(await page.locator('nav [data-page=kitchen] .navtext').innerText() === 'Food & Kitchen', 'kitchen nav label');

  // Log a meal via quick capture + Enter.
  await page.locator('#foodInput').fill('two eggs and a piece of kita');
  await page.locator('#foodInput').press('Enter');
  await page.waitForTimeout(200);
  check(await page.locator('#mealList .meal').count() === 1, 'meal logged from quick capture');
  check(await page.locator('#proteinPct').innerText() !== '0%', 'protein ring updates');

  // Open drawer, edit a macro, close.
  await page.locator('#mealList .meal').first().click();
  await page.waitForTimeout(150);
  check(await page.locator('#drawer').evaluate(el => el.classList.contains('open')), 'meal drawer opens');
  await page.locator('#drawer input[type=number]').first().fill('30');
  await page.locator('#drawer input[type=number]').first().dispatchEvent('change');
  await page.waitForTimeout(150);
  await page.keyboard.press('Escape');
  check(!(await page.locator('#drawer').evaluate(el => el.classList.contains('open'))), 'drawer closes with Escape');

  // Hydration KPI.
  await page.evaluate(() => document.querySelector('.kpi.tap').click());
  check((await page.locator('#waterV').innerText()).startsWith('0.25'), 'hydration increments');
  check(await page.evaluate(() => !!JSON.parse(localStorage.getItem('nutrios.v2') || '{}').meals?.length), 'state persisted to localStorage');

  // Add modal opens, estimates live as you type, and closes.
  await page.evaluate(() => document.querySelector('#addBtn').click());
  check(await page.locator('#modal').evaluate(el => el.classList.contains('open')), 'add modal opens');
  await page.locator('#mName').fill('two eggs and kita');
  await page.waitForTimeout(100);
  check(await page.locator('#mP').inputValue() !== '', 'add modal estimates protein while typing');
  check(await page.locator('.portion .pill').count() > 0, 'portion choices render in the modal');
  await page.locator('#modalBox [data-click=closeModal]').first().click();
  check(!(await page.locator('#modal').evaluate(el => el.classList.contains('open'))), 'add modal closes');

  // Switch to settings, toggle dark mode, edit goal.
  await page.locator('nav [data-page=settings]').first().click();
  check(await page.locator('#settings').evaluate(el => el.classList.contains('active')), 'settings page opens');
  await page.locator('#prefs .planrow', { hasText: 'Dark mode' }).locator('input').check();
  check(await page.evaluate(() => document.body.classList.contains('dark')), 'dark mode toggles');
  await page.locator('#gP').fill('120');
  await page.locator('#gP').dispatchEvent('change');
  await page.waitForTimeout(100);
  check(await page.evaluate(() => JSON.parse(localStorage.getItem('nutrios.v2')).goals.p === 120), 'protein goal saves');

  // MCP card renders (signed-out state shows sign-in prompt).
  await page.waitForTimeout(100);
  const mcpCard = page.locator('#mcpBox');
  check(await mcpCard.isVisible(), 'MCP card is visible');
  const mcpText = await mcpCard.innerText();
  check(mcpText.includes('MCP Server'), 'MCP card renders');
  check(mcpText.includes('Sign in required') || mcpText.includes('Add Supabase'), 'MCP card shows correct state');

  // Reload, confirm persistence.
  await page.reload({ waitUntil: 'networkidle' });
  check(await page.locator('#mealList .meal').count() === 1, 'meal survives reload');
  check(await page.evaluate(() => document.body.classList.contains('dark')), 'dark mode survives reload');

  // Export download works.
  await page.evaluate(() => document.querySelector('[data-click=navigate][data-arg=settings]').click());
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 4000 }).catch(() => null),
    page.locator('[data-click=exportData]').click()
  ]);
  check(!!download, 'export triggers a download');
  if (download) {
    const exported = readFileSync(await download.path(), 'utf8');
    check(!exported.includes('nt_mcp_'), 'export omits the MCP key');
  }

  // Import restores the backup and drops stale queued writes.
  const path = download ? await download.path() : null;
  if (path) {
    await page.evaluate(() => localStorage.setItem('nutrios.queue', JSON.stringify([{ table: 'meals', type: 'upsert', data: { id: 'stale' } }])));
    await page.locator('#importFile').setInputFiles(path);
    await page.waitForTimeout(300);
    check(await page.locator('#mealList .meal').count() === 1, 'import restores backup');
    check(await page.evaluate(() => localStorage.getItem('nutrios.queue')) === '[]', 'import clears the pending queue');
  }

  // Navigate every page.
  for (const p of ['overview', 'kitchen', 'insights', 'planner', 'progress', 'settings', 'diary', 'vitamins']) {
    await page.evaluate(p => document.querySelector('[data-click=navigate][data-arg="' + p + '"]')?.click(), p);
    await page.waitForTimeout(60);
  }
  check(await page.locator('.page.active').count() === 1, 'one page active after navigation');

  // Reset data, including any stale queue entries.
  await page.evaluate(() => document.querySelector('[data-click=navigate][data-arg=settings]')?.click());
  await page.evaluate(() => localStorage.setItem('nutrios.queue', JSON.stringify([{ table: 'meals', type: 'upsert', data: { id: 'stale' } }])));
  await page.locator('#resetBtn').click();
  await page.locator('#resetBtn').click();
  await page.waitForTimeout(200);
  check(await page.evaluate(() => (JSON.parse(localStorage.getItem('nutrios.v2')).meals || []).length === 0), 'reset clears meals');
  check(await page.evaluate(() => localStorage.getItem('nutrios.queue')) === '[]', 'reset clears the pending queue');

  check(errors.length === 0, 'no console/page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  console.log('\nSMOKE PASS');
} catch (e) {
  console.error('\nSMOKE FAIL:', e.message);
  if (errors.length) console.error(errors.join('\n'));
  process.exitCode = 1;
} finally {
  await browser.close();
  if (server) await server.close();
  if (smokeOut) rmSync(smokeOut, { recursive: true, force: true });
}
