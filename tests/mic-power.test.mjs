// AE Shinity — the microphone must not keep the phone warm: leaving the app turns it off (one touch brings it back),
// and a silent room for 90 s switches sound reaction off by itself. Usage: node tests/mic-power.test.mjs
import { createRequire } from 'module';
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const results = []; const check = (n, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info ? '  — ' + info : ''}`); };
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const lib = fs.mkdtempSync(path.join(os.tmpdir(), 'lumina-mic-'));
const srv = spawn(process.execPath, [path.join(here, 'lumina-dev-server.mjs'), '8874'], { env: { ...process.env, LUMINA_FS_DIR: lib, LUMINA_STUDIO_PASSWORD: 'x' }, stdio: 'pipe' });
process.on('exit', () => { try { srv.kill(); } catch { /* ignore */ } });
await new Promise(r => srv.stdout.on('data', d => String(d).includes('dev server') && r()));
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await ctx.addInitScript(() => {
    const AC = window.AudioContext; window.AudioContext = function (...a) { const c = new AC(...a); window.__ctx = c; return c; }; window.AudioContext.prototype = AC.prototype;
    window.__streams = [];
    navigator.mediaDevices.getUserMedia = async () => { const c = window.__ctx, md = c.createMediaStreamDestination(); window.__streams.push(md.stream); return md.stream; }; // a silent room
    let hidden = false; Object.defineProperty(document, 'hidden', { get: () => hidden }); Object.defineProperty(document, 'visibilityState', { get: () => hidden ? 'hidden' : 'visible' });
    window.__hide = (h) => { hidden = h; document.dispatchEvent(new Event('visibilitychange')); };
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(String(e)));
  const live = () => page.evaluate(() => window.__streams.filter(s => s.getTracks().some(t => t.readyState === 'live')).length);
  await page.goto('http://localhost:8874/gallery.html', { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.__lumina && document.querySelectorAll('.screen').length);
  await page.click('#playBtn'); await page.waitForFunction(() => window.__lumina.state.shown, null, { timeout: 30000 });
  await page.evaluate(() => document.querySelector('#fxBtn').click()); await page.waitForSelector('#settings:not([hidden])');
  await page.click('#interactToggles [data-opt=listen]'); await wait(800); await page.click('#closeSettings');
  check('sound reaction turns the microphone on', (await page.evaluate(() => window.__lumina.state.listen)) && await live() === 1);
  await page.evaluate(() => window.__hide(true)); await wait(400);
  check('leaving the app stops the microphone', !(await page.evaluate(() => window.__lumina.state.listen)) && await live() === 0, `${await live()} live tracks`);
  await page.evaluate(() => window.__hide(false)); await wait(400);
  const toastTxt = await page.evaluate(() => document.body.innerText);
  check('coming back says one touch brings it back', /重新開啟聲音互動|turn sound reaction back on/.test(toastTxt));
  check('it does not reopen on its own', await live() === 0);
  await page.mouse.click(195, 420); await wait(1000);
  check('one touch turns it back on', (await page.evaluate(() => window.__lumina.state.listen)) && await live() === 1);
  console.log('waiting 95 s of silence…'); await wait(95000);
  check('a silent room switches it off after 90 s', !(await page.evaluate(() => window.__lumina.state.listen)) && await live() === 0, `${await live()} live tracks`);
  check('no page errors', errs.length === 0, errs.join(' | '));
} finally { await browser.close(); srv.kill(); }
console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed`);
process.exit(results.every(Boolean) ? 0 : 1);
