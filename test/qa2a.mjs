import { chromium } from '/workspace/Game-Anything-main/node_modules/playwright/index.mjs';
const base = process.argv[2] || 'http://localhost:18765/';
const tag = process.argv[3] || 'local2';
const T = '/workspace/hand-finger-game/test/';
const QA = '/workspace/hand-finger-game/qa/';
const log = []; const say = (...a) => { const l = a.map(String).join(' '); log.push(l); console.log(l); };
const fs = await import('fs');

async function launch(y4m) {
  const args = ['--use-fake-ui-for-media-stream'];
  if (y4m !== 'none') args.push('--use-fake-device-for-media-stream');
  if (y4m && y4m !== 'none') args.push('--use-file-for-fake-video-capture=' + y4m);
  return chromium.launch({ executablePath: '/usr/bin/google-chrome', args });
}
async function open(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, permissions: ['camera'], ...opts });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200)); });
  await page.goto(base + (base.includes('?') ? '&' : '?') + 'qa=' + Date.now(), { waitUntil: 'load' });
  await page.waitForFunction(() => /準備好|失敗/.test(document.getElementById('load-status').textContent), null, { timeout: 90000 });
  say(tag, 'version:', await page.textContent('#version-label'));
  return { ctx, page, errors };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- 主頁 ----------
{
  const b = await launch(T + 'fake_one.y4m');
  const { page } = await open(b);
  await page.screenshot({ path: QA + tag + '-home.png' });
  await b.close();
}

// ---------- 手指遊戲（確認仲用得） ----------
{
  const b = await launch(T + 'fake_one.y4m');
  const { page, errors } = await open(b);
  await page.click('#btn-practice');
  await page.waitForSelector('#screen-play.active');
  await sleep(4000);
  say(tag, '[finger] practice readout:', await page.textContent('#cam-readout'));
  await page.click('#btn-home');
  await page.click('#btn-start');
  await page.waitForFunction(() => window.__fingerGame.state.roundActive, null, { timeout: 20000 });
  const t0 = Date.now();
  while (Date.now() - t0 < 150000) {
    if (await page.evaluate(() => window.__fingerGame.state.screen === 'result')) break;
    await sleep(250);
  }
  const results = await page.evaluate(() => window.__fingerGame.state.results);
  say(tag, '[finger] challenge results:', results.map(r => r.target + (r.ok ? '✓' : '✗')).join(' '), 'consistent:', results.every(r => r.ok === (r.target === 1)), 'score:', await page.textContent('#result-score'));
  say(tag, '[finger] errors:', JSON.stringify(errors));
  await b.close();
}

// ---------- 氣球：用手（靜止手部相片做假鏡頭，氣球升上去會碰到手） ----------
{
  const b = await launch(T + 'fake_two_long.y4m');
  const { page, errors } = await open(b);
  await page.click('#btn-balloon');
  await page.waitForFunction(() => window.__games2.balloon.active, null, { timeout: 30000 });
  const t0 = Date.now();
  let shot = false, shotPop = false;
  while (Date.now() - t0 < 45000) {
    const st = await page.evaluate(() => { const b = window.__games2.balloon; return { active: b.active, score: b.score, byHand: b.poppedByHand, ptrs: b.pointers.length, left: b.timeLeft, screen: window.HFG.state.screen, fx: b.fx.length }; });
    if (!shot && st.left < 24) { await page.screenshot({ path: QA + tag + '-balloon-play.png' }); shot = true; say(tag, '[balloon-hand] mid:', JSON.stringify(st)); }
    if (!shotPop && st.score > 0) { await page.screenshot({ path: QA + tag + '-balloon-pop.png' }); shotPop = true; say(tag, '[balloon-hand] first pop:', JSON.stringify(st)); }
    if (st.screen === 'result2') break;
    await sleep(150);
  }
  await page.waitForSelector('#screen-result2.active', { timeout: 10000 });
  const st = await page.evaluate(() => { const b = window.__games2.balloon; return { score: b.score, byHand: b.poppedByHand, byTap: b.poppedByTap, active: b.active }; });
  say(tag, '[balloon-hand] end:', JSON.stringify(st), '| title:', await page.textContent('#result2-title'), '| score shown:', await page.textContent('#result2-score'), '| stars:', await page.textContent('#result2-stars'), '| elapsed since start(s):', ((Date.now() - t0) / 1000).toFixed(1));
  await page.screenshot({ path: QA + tag + '-balloon-result.png' });
  say(tag, '[balloon-hand] errors:', JSON.stringify(errors));
  await b.close();
}

// ---------- 氣球：冇見到手，用撳（後備） ----------
{
  const b = await launch(null); // 綠色測試畫面，冇手
  const { page, errors } = await open(b);
  await page.click('#btn-balloon');
  await page.waitForFunction(() => window.__games2.balloon.active, null, { timeout: 30000 });
  let taps = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 40000) {
    const st = await page.evaluate(() => { const b = window.__games2.balloon; const c = document.getElementById('canvas-balloon'); const r = c.getBoundingClientRect(); const dpr = c.width / r.width;
      return { screen: window.HFG.state.screen, ptrs: b.pointers.length, list: b.list.map(bl => ({ x: r.left + (bl.x + (bl.dx || 0)) / dpr, y: r.top + bl.y / dpr })), hint: document.getElementById('balloon-hint').textContent }; });
    if (st.screen === 'result2') break;
    const vis = st.list.find(p => p.y > 80 && p.y < 760);
    if (vis && st.ptrs === 0) { await page.mouse.click(vis.x, vis.y); taps++; }
    await sleep(200);
  }
  const st = await page.evaluate(() => { const b = window.__games2.balloon; return { score: b.score, byHand: b.poppedByHand, byTap: b.poppedByTap }; });
  say(tag, '[balloon-tap fallback] taps:', taps, JSON.stringify(st), '| detail:', (await page.textContent('#result2-detail')).replace(/\s+/g, ' '));
  say(tag, '[balloon-tap] errors:', JSON.stringify(errors));
  await b.close();
}
fs.writeFileSync(QA + tag + '-qa-part1.txt', log.join('\n'));
