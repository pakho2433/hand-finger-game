import { chromium } from '/workspace/Game-Anything-main/node_modules/playwright/index.mjs';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const p = await b.newPage();
await p.goto('http://localhost:18765/');
await p.waitForTimeout(3000);
console.log(await p.evaluate(async () => { try { const v = await import('./vendor/tasks-vision/vision_bundle.mjs'); return Object.keys(v).join(','); } catch (e) { return 'ERR ' + e.message; } }));
console.log(await p.evaluate(() => typeof window.FingerCount));
await b.close();
