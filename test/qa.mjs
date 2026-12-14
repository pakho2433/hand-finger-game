import { chromium } from '/workspace/Game-Anything-main/node_modules/playwright/index.mjs';
import fs from 'fs';
const base = process.argv[2] || 'http://localhost:18765/';
const tag = process.argv[3] || 'local';
const T = '/workspace/hand-finger-game/test/';
const QA = '/workspace/hand-finger-game/qa/';
const log = []; const say = (...a) => { const l = a.map(String).join(' '); log.push(l); console.log(l); };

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
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  const bad = [];
  page.on('response', (r) => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url()); });
  await page.goto(base, { waitUntil: 'load' });
  await page.waitForFunction(() => /準備好|失敗/.test(document.getElementById('load-status').textContent), null, { timeout: 90000 });
  say(tag, 'load-status:', await page.textContent('#load-status'), '| version:', await page.textContent('#version-label'), '| model source:', await page.evaluate(() => window.__fingerGame.state.modelSource));
  return { ctx, page, errors, bad };
}
const readout = (page) => page.textContent('#cam-readout');

// ---------- A. 一隻手指相片做假鏡頭：主頁、練習、挑戰（目標 1 會得分，目標 2 會超時） ----------
{
  const b = await launch(T + 'fake_one.y4m');
  const { ctx, page, errors, bad } = await open(b);
  await page.screenshot({ path: QA + tag + '-1-home.png' });
  await page.click('#btn-help'); await page.screenshot({ path: QA + tag + '-1b-help.png' }); await page.click('#btn-help-close');
  await page.click('#btn-practice');
  await page.waitForSelector('#screen-play.active');
  await page.waitForTimeout(4000);
  say(tag, '[one-finger video] practice readout:', await readout(page), '| big:', await page.textContent('#big-readout'), '| fingers up:', await page.evaluate(() => [...document.querySelectorAll('#finger-list span.up')].map(e => e.textContent.trim()).join(' ')));
  await page.screenshot({ path: QA + tag + '-2-practice-one-finger.png' });
  await page.click('#btn-home');

  // 挑戰
  await page.click('#btn-start');
  await page.waitForSelector('#screen-play.active');
  await page.waitForFunction(() => window.__fingerGame.state.roundActive, null, { timeout: 20000 });
  const targets = await page.evaluate(() => window.__fingerGame.state.targets);
  say(tag, '[one-finger video] targets:', targets.join(','));
  let shotGame = false, shotTwoPrompt = false;
  const t0 = Date.now();
  while (Date.now() - t0 < 150000) {
    const st = await page.evaluate(() => ({ screen: window.__fingerGame.state.screen, round: window.__fingerGame.state.round, active: window.__fingerGame.state.roundActive, target: window.__fingerGame.state.targets[window.__fingerGame.state.round], score: window.__fingerGame.state.score, results: window.__fingerGame.state.results }));
    if (st.screen === 'result') break;
    if (st.active && st.target === 1 && !shotGame && st.round >= 0) { await page.waitForTimeout(300); await page.screenshot({ path: QA + tag + '-3-game-target1-one-finger.png' }); shotGame = true; say(tag, '  round', st.round + 1, 'target 1, readout', await readout(page), 'hold', await page.evaluate(() => document.getElementById('hold-fill').style.width)); }
    if (st.active && st.target === 2 && !shotTwoPrompt) { await page.screenshot({ path: QA + tag + '-3b-game-target2-one-finger.png' }); shotTwoPrompt = true; }
    await page.waitForTimeout(200);
  }
  await page.waitForSelector('#screen-result.active', { timeout: 20000 });
  const results = await page.evaluate(() => window.__fingerGame.state.results);
  say(tag, '[one-finger video] results:', results.map(r => r.target + (r.ok ? '✓' : '✗')).join(' '), '| score:', await page.textContent('#result-score'), '| stars:', await page.textContent('#result-stars'));
  const consistent = results.every((r) => r.ok === (r.target === 1));
  say(tag, '[one-finger video] every target-1 round scored and every target-2 round timed out:', consistent);
  await page.screenshot({ path: QA + tag + '-4-result.png' });
  say(tag, 'errors:', JSON.stringify(errors), 'bad responses:', JSON.stringify(bad));
  await b.close();
}

// ---------- B. 兩隻手指相片做假鏡頭：練習 + 一回合目標 2 ----------
{
  const b = await launch(T + 'fake_two.y4m');
  const { ctx, page, errors, bad } = await open(b);
  await page.click('#btn-practice');
  await page.waitForSelector('#screen-play.active');
  await page.waitForTimeout(4000);
  say(tag, '[two-finger video] practice readout:', await readout(page), '| fingers up:', await page.evaluate(() => [...document.querySelectorAll('#finger-list span.up')].map(e => e.textContent.trim()).join(' ')));
  await page.screenshot({ path: QA + tag + '-5-practice-two-fingers.png' });
  await page.click('#btn-home');
  await page.click('#btn-start');
  await page.waitForFunction(() => window.__fingerGame.state.roundActive, null, { timeout: 20000 });
  const seen = [];
  const t0 = Date.now();
  let shot = false;
  while (Date.now() - t0 < 60000) {
    const st = await page.evaluate(() => ({ screen: window.__fingerGame.state.screen, results: window.__fingerGame.state.results, target: window.__fingerGame.state.targets[window.__fingerGame.state.round], active: window.__fingerGame.state.roundActive }));
    if (st.active && st.target === 2 && !shot) { await page.screenshot({ path: QA + tag + '-6-game-target2-two-fingers.png' }); shot = true; }
    if (st.results.length >= 2 || st.screen === 'result') { seen.push(...st.results); break; }
    await page.waitForTimeout(200);
  }
  say(tag, '[two-finger video] first rounds:', seen.map(r => r.target + (r.ok ? '✓' : '✗')).join(' '), '| consistent:', seen.every(r => r.ok === (r.target === 2)));
  say(tag, 'errors:', JSON.stringify(errors), 'bad responses:', JSON.stringify(bad));
  await b.close();
}

// ---------- C. 圖片模式：真實相片 ----------
if (base.includes('localhost')) {
  const b = await launch(null);
  const { page } = await open(b);
  const res = await page.evaluate(async () => {
    const vision = await import('./vendor/tasks-vision/vision_bundle.mjs');
    const fs2 = await vision.FilesetResolver.forVisionTasks(new URL('./vendor/tasks-vision/wasm', location.href).href);
    const im = await vision.HandLandmarker.createFromOptions(fs2, { baseOptions: { modelAssetPath: './models/hand_landmarker.task' }, runningMode: 'IMAGE', numHands: 2 });
    const out = {};
    for (const f of ['The_index_finger_was_used.jpg', 'Peace_Sign.jpg', 'Handzeichen_Peace.jpg', 'Chinese_counting.jpg']) {
      const img = new Image(); img.src = 'test/img/' + f; await img.decode();
      const r = im.detect(img);
      out[f] = (r.landmarks || []).map((h) => { const a = window.FingerCount.analyzeHand(h); return a.count + ' [' + Object.entries(a.fingers).filter(e => e[1]).map(e => e[0]).join('+') + ']'; });
    }
    return out;
  });
  for (const k of Object.keys(res)) say(tag, 'photo', k, '→', JSON.stringify(res[k]));
  await b.close();
}

// ---------- D. 冇鏡頭 / 拒絕鏡頭 ----------
{
  const b = await launch('none');
  const { page } = await open(b);
  await page.click('#btn-practice');
  await page.waitForTimeout(3000);
  say(tag, '[no camera] modal:', await page.evaluate(() => document.getElementById('modal-error').hidden ? 'hidden' : document.getElementById('error-title').textContent + ' / ' + document.getElementById('error-text').textContent));
  await page.screenshot({ path: QA + tag + '-7-no-camera.png' });
  await b.close();
}
{
  const b = await launch(T + 'fake_one.y4m');
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 } });
  await ctx.clearPermissions();
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
  });
  await page.goto(base);
  await page.waitForTimeout(3000);
  await page.click('#btn-start');
  await page.waitForTimeout(2000);
  say(tag, '[permission denied] modal:', await page.evaluate(() => document.getElementById('modal-error').hidden ? 'hidden' : document.getElementById('error-title').textContent + ' / ' + document.getElementById('error-text').textContent));
  await page.screenshot({ path: QA + tag + '-8-permission-denied.png' });
  await b.close();
}

// ---------- E. iPad 直向 ----------
{
  const b = await launch(T + 'fake_two.y4m');
  const { page } = await open(b, { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true });
  await page.tap('#btn-practice');
  await page.waitForSelector('#screen-play.active');
  await page.waitForTimeout(4000);
  say(tag, '[iPad portrait] readout:', await readout(page), '| viewport meta:', await page.getAttribute('meta[name=viewport]', 'content'), '| touch-action:', await page.evaluate(() => getComputedStyle(document.body).touchAction));
  await page.screenshot({ path: QA + tag + '-9-ipad-portrait-practice.png' });
  await b.close();
}
fs.writeFileSync(QA + tag + '-qa-log.txt', log.join('\n'));
