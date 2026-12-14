import { chromium } from '/workspace/Game-Anything-main/node_modules/playwright/index.mjs';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const p = await b.newPage();
p.on('pageerror', e => console.log('pageerror', e.message));
await p.goto('http://localhost:18765/');
await p.waitForTimeout(1500);
const res = await p.evaluate(async () => {
  const vision = await import('./vendor/tasks-vision/vision_bundle.mjs');
  const fs2 = await vision.FilesetResolver.forVisionTasks(new URL('./vendor/tasks-vision/wasm', location.href).href);
  const pl = await vision.PoseLandmarker.createFromOptions(fs2, { baseOptions: { modelAssetPath: './models/pose_landmarker_lite.task' }, runningMode: 'IMAGE', numPoses: 1 });
  const out = {};
  for (const f of ['akimbo.png','kylie.jpg','ranger.jpg','squatth.jpg','tpose.png','tree.jpg','tree2.jpg','stand.jpg','children.jpg','jj.jpg','sq1.jpg','sq2.jpg','sq3.jpg','sq4.jpg','frames_01.png','frames_02.png','frames_03.png','frames_04.png','frames_05.png','frames_06.png','frames_07.png','p_squat.png','p_armsup.png','p_oneleg.png','p_hips.png','p_tpose.png','p_stand.png']) {
    const img = new Image(); img.src = (f.startsWith('p_') ? 'test/pose/' : 'test/pose/') + f; await img.decode();
    const r = pl.detect(img);
    const lm = r.landmarks && r.landmarks[0];
    if (!lm) { out[f] = 'no pose'; continue; }
    const c = window.PoseCheck.classify(lm);
    const ft = c.f || {};
    const k = (x) => typeof x === 'number' ? +x.toFixed(2) : x;
    out[f] = { pose: c.pose, legsSeen: c.legsSeen, scores: c.scores && Object.fromEntries(Object.entries(c.scores).map(([a,b]) => [a,k(b)])),
      wrUp: [k(ft.wrUpL), k(ft.wrUpR)], wrLevel: [k(ft.wrLevelL), k(ft.wrLevelR)], wrOut: [k(ft.wrOutL), k(ft.wrOutR)], wrHip: [k(ft.wrHipL), k(ft.wrHipR)], elOut: [k(ft.elOutL), k(ft.elOutR)], ankleDiff: k(ft.ankleDiff), kneeDiff: k(ft.kneeDiff), hipAnkle: k(ft.hipAnkle), knee: [k(ft.kneeAngleL), k(ft.kneeAngleR)], legsVis: k(ft.legsVis), hipStandAnkle: k(ft.hipStandAnkle), ankleVis: k(ft.ankleVis) };
  }
  return out;
});
for (const [f, v] of Object.entries(res)) console.log(f, JSON.stringify(v));
await b.close();
