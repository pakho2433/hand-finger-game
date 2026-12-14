import { chromium } from '/workspace/Game-Anything-main/node_modules/playwright/index.mjs';
const base = process.argv[2];
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=/workspace/hand-finger-game/test/fake_two.y4m'] });
const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, permissions: ['camera'] });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto(base);
await page.waitForFunction(() => /準備好/.test(document.getElementById('load-status').textContent), null, { timeout: 90000 });
await page.click('#btn-start');
const t0 = Date.now(); let shot = false;
while (Date.now() - t0 < 170000) {
  const st = await page.evaluate(() => { const s = window.__fingerGame.state; return { screen: s.screen, active: s.roundActive, target: s.targets[s.round], results: s.results, hold: document.getElementById('hold-fill').style.width, readout: document.getElementById('cam-readout').textContent }; });
  if (st.screen === 'result') break;
  if (st.active && st.target === 2 && !shot && st.hold !== '0%' && st.hold !== '') { await page.screenshot({ path: '/workspace/hand-finger-game/qa/live-6-game-target2-two-fingers.png' }); shot = true; console.log('shot hold', st.hold, st.readout); }
  await page.waitForTimeout(150);
}
await page.waitForSelector('#screen-result.active', { timeout: 20000 });
const r = await page.evaluate(() => window.__fingerGame.state.results);
console.log('results', r.map(x => x.target + (x.ok ? '✓' : '✗')).join(' '), 'consistent', r.every(x => x.ok === (x.target === 2)), 'score', await page.textContent('#result-score'), 'errors', JSON.stringify(errs));
await page.screenshot({ path: '/workspace/hand-finger-game/qa/live-6b-result-two-fingers.png' });
await b.close();
