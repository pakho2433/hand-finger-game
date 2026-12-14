import { chromium } from '/workspace/Game-Anything-main/node_modules/playwright/index.mjs';
import fs from 'fs';
const base = process.argv[2] || 'http://localhost:18765/';
const tag = process.argv[3] || 'local';
const fake = process.argv[4] || '';
const QA = '/workspace/hand-finger-game/qa';
const args = ['--use-fake-ui-for-media-stream'];
if (fake) args.push('--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + fake);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args });
const log = [];
const say = (...a) => { const l = a.join(' '); log.push(l); console.log(l); };

async function run(opts, label) {
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1, permissions: ['camera'], ...opts });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  const reqs = [];
  page.on('response', (r) => reqs.push(r.status() + ' ' + r.url()));
  await page.goto(base, { waitUntil: 'load' });
  await page.waitForFunction(() => document.getElementById('load-status').textContent.includes('準備好') || document.getElementById('load-status').textContent.includes('失敗'), null, { timeout: 60000 });
  say(label, 'load-status:', await page.textContent('#load-status'), '| version:', await page.textContent('#version-label'));
  return { ctx, page, errors, reqs };
}

// 1) 主頁 + 自由練習 + 挑戰
{
  const { ctx, page, errors, reqs } = await run({}, tag);
  await page.screenshot({ path: QA + '/' + tag + '-1-home.png' });
  await page.click('#btn-help'); await page.screenshot({ path: QA + '/' + tag + '-1b-help.png' }); await page.click('#btn-help-close');

  await page.click('#btn-practice');
  await page.waitForSelector('#screen-play.active', { timeout: 20000 });
  await page.waitForTimeout(5000);
  const vid = await page.evaluate(() => ({ w: video.videoWidth, h: video.videoHeight, paused: video.paused, tracks: (video.srcObject ? video.srcObject.getVideoTracks().length : 0) }));
  say(tag, 'practice video:', JSON.stringify(vid), '| readout:', await page.textContent('#big-readout'));
  await page.screenshot({ path: QA + '/' + tag + '-2-practice.png' });

  // 圖片模式：用真實相片測試 MediaPipe + 計數
  const imgs = fs.readdirSync('/workspace/hand-finger-game/test/img').filter((f) => f.endsWith('.jpg') && f !== 'contact.jpg');
  const res = await page.evaluate(async (imgs) => {
    const lm = window.__fingerGame.state.landmarker;
    const out = {};
    // 另開 IMAGE 模式 landmarker
    const vision = await import('./vendor/tasks-vision/vision_bundle.mjs');
    const fs2 = await vision.FilesetResolver.forVisionTasks(new URL('./vendor/tasks-vision/wasm', location.href).href);
    const im = await vision.HandLandmarker.createFromOptions(fs2, { baseOptions: { modelAssetPath: './models/hand_landmarker.task' }, runningMode: 'IMAGE', numHands: 2 });
    for (const f of imgs) {
      const img = new Image(); img.src = 'test/img/' + f; await img.decode();
      const r = im.detect(img);
      out[f] = (r.landmarks || []).map((h) => { const a = window.FingerCount.analyzeHand(h); return { count: a.count, fingers: a.fingers }; });
      out[f + '#landmarks'] = r.landmarks;
    }
    return out;
  }, base.includes('localhost') ? imgs : []);
  fs.writeFileSync('/workspace/hand-finger-game/test/photo-results-' + tag + '.json', JSON.stringify(res));
  for (const k of Object.keys(res)) if (!k.includes('#')) say(tag, 'photo', k, JSON.stringify(res[k]));
  await ctx.close();
}
fs.writeFileSync(QA + '/' + tag + '-log-part1.txt', log.join('\n'));
await browser.close();
