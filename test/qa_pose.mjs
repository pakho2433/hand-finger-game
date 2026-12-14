import { chromium } from '/workspace/Game-Anything-main/node_modules/playwright/index.mjs';
import fs from 'fs';
const base = process.argv[2] || 'http://localhost:18765/';
const tag = process.argv[3] || 'local2';
const video = process.argv[4];
const label = process.argv[5] || 'pose';
const forceSeq = process.argv[6] ? process.argv[6].split(',') : null;
const maxMs = Number(process.argv[7] || 200000);
const QA = '/workspace/hand-finger-game/qa/';
const log = []; const say = (...a) => { const l = a.map(String).join(' '); log.push(l); console.log(l); };
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + video] });
const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, permissions: ['camera'] });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200)); });
await page.goto(base + '?qa=' + Date.now());
await page.waitForFunction(() => /準備好|失敗/.test(document.getElementById('load-status').textContent), null, { timeout: 90000 });
await page.click('#btn-pose');
await page.waitForSelector('#screen-pose.active', { timeout: 30000 });
say(tag, label, 'pose model source:', await page.evaluate(() => window.__games2.poseLm && window.__games2.poseLm._src));
await page.waitForFunction(() => window.__games2.pose.active, null, { timeout: 30000 });
if (forceSeq) { await page.evaluate((s) => { window.__games2.pose.seq = s; }, forceSeq); }
const t0 = Date.now();
let lastKey = '', shots = { hold: false, match: false };
const timeline = [];
while (Date.now() - t0 < maxMs) {
  const st = await page.evaluate(() => { const p = window.__games2.pose; const r = p.lastResult; return { screen: window.HFG.state.screen, round: p.round, target: p.seq[p.round], active: p.active, detected: r ? r.pose : null, matches: r ? r.matches : null, legsSeen: r ? r.legsSeen : null, hold: +p.holdProgress.toFixed(2), matched: p.matched, results: p.results, score: p.score, status: document.getElementById('pose-status').textContent, ring: document.getElementById('pose-ring-text').textContent }; });
  const t = ((Date.now() - t0) / 1000).toFixed(1);
  const key = [st.round, st.target, st.detected, (st.matches || []).join('+'), st.hold > 0 ? 'holding' : '', st.results.length, st.screen].join('|');
  if (key !== lastKey) { say(tag, label, t + 's', JSON.stringify({ round: st.round + 1, target: st.target, detected: st.detected, matches: st.matches, hold: st.hold, done: st.results.length, status: st.status })); lastKey = key; timeline.push({ t, ...st }); }
  if (!shots.match && st.active && st.matches && st.target && st.matches.includes(st.target) && st.hold > 0.25 && st.hold < 0.9) { await page.screenshot({ path: QA + tag + '-' + label + '-holding.png' }); shots.match = true; }
  if (st.screen === 'result2') break;
  await page.waitForTimeout(120);
}
const end = await page.evaluate(() => { const p = window.__games2.pose; return { results: p.results, holdLog: p.holdLog, score: p.score, screen: window.HFG.state.screen }; });
say(tag, label, 'END', JSON.stringify(end), '| shown:', await page.textContent('#result2-score'), await page.textContent('#result2-stars'));
if (end.screen === 'result2') await page.screenshot({ path: QA + tag + '-' + label + '-result.png' });
say(tag, label, 'errors:', JSON.stringify(errors));
fs.writeFileSync(QA + tag + '-' + label + '-log.txt', log.join('\n'));
await b.close();
