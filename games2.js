// 篤爆氣球（30 秒）＋ 全身動作跟住做（保持 1.5 秒）
const $ = (id) => document.getElementById(id);
const H = () => window.HFG;
const MP_VERSION = '1.4.0';

function ready() {
  return new Promise((res) => {
    if (window.HFG) return res();
    const t = setInterval(() => { if (window.HFG) { clearInterval(t); res(); } }, 20);
  });
}

// ---------- 共用鏡頭 ----------
let stream = null;
async function openCamera(videoEl) {
  if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    const e = new Error('unsupported'); e.name = 'NotSupportedError'; throw e;
  }
  if (!stream || !stream.active) {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } });
  }
  videoEl.srcObject = stream;
  await new Promise((res) => { if (videoEl.readyState >= 2) return res(); videoEl.onloadedmetadata = () => res(); });
  await videoEl.play().catch(() => {});
}
function closeCamera() {
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
  $('video-balloon').srcObject = null;
  $('video-pose').srcObject = null;
}

let pending = null; // 'balloon' | 'pose'
async function enter(kind) {
  pending = kind;
  H().state.pendingMode = kind;
  $('modal-error').hidden = true;
  try {
    H().setLoad('開啟緊鏡頭…');
    if (kind === 'balloon') {
      await Promise.all([openCamera($('video-balloon')), loadHand()]);
      startBalloon();
    } else {
      await Promise.all([openCamera($('video-pose')), loadPose()]);
      startPose();
    }
    H().setLoad('✅ 已準備好');
  } catch (err) {
    console.warn(err);
    closeCamera();
    H().showScreen('home');
    if (err && /model|fetch|import|wasm|network/i.test(String(err.message || err)) && !/NotAllowed|NotFound/.test(err.name || '')) {
      H().showError('未能載入追蹤程式', '下載追蹤程式時出現問題，請檢查網絡連線，然後撳「再試一次」。');
    } else {
      const [t, m] = H().cameraErrorInfo(err);
      H().showError(t, m);
    }
  }
}

function goHome() {
  balloon.active = false; balloon.token++;
  pose.active = false; pose.token++;
  $('balloon-msg').hidden = true; $('pose-msg').hidden = true;
  closeCamera();
  H().showScreen('home');
}

// ---------- 模型 ----------
let handLm = null, handLoading = null, poseLm = null, poseLoading = null;
async function makeLandmarker(kind) {
  const sources = [
    { name: '內置', lib: './vendor/tasks-vision/vision_bundle.mjs', wasm: new URL('./vendor/tasks-vision/wasm', location.href).href,
      model: kind === 'hand' ? './models/hand_landmarker.task' : './models/pose_landmarker_lite.task' },
    { name: '網上後備', lib: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@' + MP_VERSION + '/vision_bundle.mjs',
      wasm: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@' + MP_VERSION + '/wasm',
      model: kind === 'hand' ? 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'
        : 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task' },
  ];
  let lastErr;
  for (const s of sources) {
    try {
      const vision = await import(s.lib);
      const fileset = await vision.FilesetResolver.forVisionTasks(s.wasm);
      const Cls = kind === 'hand' ? vision.HandLandmarker : vision.PoseLandmarker;
      const opts = (delegate) => kind === 'hand'
        ? { baseOptions: { modelAssetPath: s.model, delegate }, runningMode: 'VIDEO', numHands: 2 }
        : { baseOptions: { modelAssetPath: s.model, delegate }, runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: 0.5 };
      try { const lm = await Cls.createFromOptions(fileset, opts('GPU')); lm._src = s.name; return lm; }
      catch (e) { const lm = await Cls.createFromOptions(fileset, opts('CPU')); lm._src = s.name; return lm; }
    } catch (e) { lastErr = e; console.warn(kind, 'load failed', s.name, e); }
  }
  throw lastErr || new Error('model load failed');
}
function loadHand() {
  if (handLm) return Promise.resolve(handLm);
  if (!handLoading) handLoading = makeLandmarker('hand').then((lm) => (handLm = lm)).catch((e) => { handLoading = null; throw e; });
  return handLoading;
}
function loadPose() {
  if (poseLm) return Promise.resolve(poseLm);
  if (!poseLoading) poseLoading = makeLandmarker('pose').then((lm) => (poseLm = lm)).catch((e) => { poseLoading = null; throw e; });
  return poseLoading;
}

// 將影片座標（0..1）轉做畫布座標，配合 object-fit: cover 同鏡像
function mapper(videoEl, canvas) {
  const cw = canvas.width, ch = canvas.height;
  const vw = videoEl.videoWidth || 640, vh = videoEl.videoHeight || 480;
  const s = Math.max(cw / vw, ch / vh);
  const ox = (cw - vw * s) / 2, oy = (ch - vh * s) / 2;
  return (p) => {
    const x = ox + p.x * vw * s;
    return { x: cw - x, y: oy + p.y * vh * s };
  };
}
function fitCanvas(canvas) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  return dpr;
}

// =====================================================================
//  🎈 篤爆氣球
// =====================================================================
const BALLOON_TIME = 30;
const balloon = {
  active: false, token: 0, start: 0, score: 0, poppedByHand: 0, poppedByTap: 0,
  list: [], fx: [], spawnIn: 0, lastT: 0, pointers: [], hands: [], handSeenAt: 0, lastVideoTime: -1,
};
const BCOLORS = ['#ff4d6d', '#ffb703', '#3ddc97', '#4cc9f0', '#b388ff', '#ff8fab', '#f77f00', '#06d6a0'];

function startBalloon() {
  const b = balloon;
  b.token++; b.score = 0; b.poppedByHand = 0; b.poppedByTap = 0;
  b.list = []; b.fx = []; b.spawnIn = 0; b.pointers = []; b.hands = []; b.lastVideoTime = -1; b.active = false;
  $('balloon-score').textContent = '0';
  $('balloon-time').textContent = BALLOON_TIME;
  H().showScreen('balloon');
  countdownBalloon(b.token);
}
async function countdownBalloon(token) {
  const o = $('balloon-msg');
  for (const t of ['準備好未？', '3', '2', '1', '開始！']) {
    if (token !== balloon.token) return;
    $('balloon-msg-text').textContent = t; o.hidden = false;
    H().sfx.tick();
    await new Promise((r) => setTimeout(r, t === '準備好未？' ? 1000 : 600));
  }
  o.hidden = true;
  if (token !== balloon.token) return;
  balloon.active = true;
  balloon.start = performance.now();
  balloon.lastT = balloon.start;
}

function spawnBalloon(cw, ch, dpr) {
  const scale = Math.min(1.3, Math.max(0.65, Math.min(cw, ch * 1.4) / (1100 * dpr)));
  const r = (Math.random() * 22 + 44) * dpr * scale;
  balloon.list.push({
    x: r * 1.2 + Math.random() * (cw - 2.4 * r), y: ch + r * 1.4, r,
    vy: ch / (Math.random() * 3 + 5.5),
    phase: Math.random() * Math.PI * 2, sway: (Math.random() * 20 + 10) * dpr,
    color: BCOLORS[Math.floor(Math.random() * BCOLORS.length)],
  });
}

function popBalloon(idx, by) {
  const bl = balloon.list[idx];
  balloon.list.splice(idx, 1);
  balloon.score += 1;
  if (by === 'hand') balloon.poppedByHand++; else balloon.poppedByTap++;
  $('balloon-score').textContent = balloon.score;
  const cx = bl.x + (bl.dx || 0);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2, sp = (Math.random() * 220 + 80) * dpr;
    balloon.fx.push({ type: 'p', x: cx, y: bl.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.6, color: bl.color, r: (Math.random() * 5 + 3) * dpr });
  }
  balloon.fx.push({ type: 't', x: cx, y: bl.y, life: 0.8, text: '💥 +1' });
  balloon.fx.push({ type: 'r', x: cx, y: bl.y, life: 0.35, r: bl.r });
  H().tone(300 + Math.random() * 200, 0.08, 'square', 0, 0.18);
  H().tone(900 + Math.random() * 300, 0.12, 'triangle', 0.03, 0.2);
}

function balloonFrame(now) {
  const b = balloon;
  const canvas = $('canvas-balloon'), ctx = canvas.getContext('2d');
  const dpr = fitCanvas(canvas);
  const cw = canvas.width, ch = canvas.height;
  const dt = Math.min(0.05, (now - b.lastT) / 1000 || 0);
  b.lastT = now;
  const video = $('video-balloon');

  if (handLm && video.readyState >= 2 && video.currentTime !== b.lastVideoTime) {
    b.lastVideoTime = video.currentTime;
    try {
      const res = handLm.detectForVideo(video, performance.now());
      const map = mapper(video, canvas);
      const pts = [];
      (res.landmarks || []).forEach((lm) => {
        for (const i of [0, 4, 8, 9, 12, 16, 20]) pts.push(map(lm[i]));
        for (const i of [8, 12, 4]) { const a = map(lm[i]), c = map(lm[9]); pts.push({ x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }); }
      });
      b.hands = res.landmarks || [];
      if (pts.length) { b.pointers = pts; b.handSeenAt = now; }
      else if (now - b.handSeenAt > 250) { b.pointers = []; }
    } catch (e) { console.warn(e); }
  }
  const handVisible = b.pointers.length > 0;
  $('balloon-hint').textContent = handVisible ? '✋ 用手篤爆氣球！' : '✋ 將手放喺鏡頭前面（或者用手指撳氣球）';

  if (b.active) {
    const elapsed = (now - b.start) / 1000;
    const left = Math.max(0, BALLOON_TIME - elapsed);
    $('balloon-time').textContent = Math.ceil(left);
    b.timeLeft = left;

    b.spawnIn -= dt;
    if (b.spawnIn <= 0 && left > 1.0) {
      spawnBalloon(cw, ch, dpr);
      if (Math.random() < 0.4) spawnBalloon(cw, ch, dpr);
      b.spawnIn = Math.max(0.35, 0.85 - elapsed * 0.012);
    }
    const t = now / 1000;
    for (let i = b.list.length - 1; i >= 0; i--) {
      const bl = b.list[i];
      bl.y -= bl.vy * dt;
      bl.dx = Math.sin(t * 1.6 + bl.phase) * bl.sway;
      if (bl.y < -bl.r * 2.6) { b.list.splice(i, 1); continue; }
      if (handVisible) {
        const cx = bl.x + bl.dx, cy = bl.y;
        const hit = b.pointers.some((p) => Math.hypot(p.x - cx, p.y - cy) < bl.r * 1.05 + 14 * dpr);
        if (hit) popBalloon(i, 'hand');
      }
    }
    if (left <= 0) { b.active = false; finishBalloon(); return; }
  }

  ctx.clearRect(0, 0, cw, ch);
  for (const bl of b.list) drawBalloon(ctx, bl, dpr);
  for (let i = b.fx.length - 1; i >= 0; i--) {
    const f = b.fx[i];
    f.life -= dt;
    if (f.life <= 0) { b.fx.splice(i, 1); continue; }
    if (f.type === 'p') {
      f.x += f.vx * dt; f.y += f.vy * dt; f.vy += 500 * dpr * dt;
      ctx.globalAlpha = Math.max(0, f.life / 0.6);
      ctx.fillStyle = f.color; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
    } else if (f.type === 'r') {
      ctx.globalAlpha = Math.max(0, f.life / 0.35);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 6 * dpr;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (1 + (0.35 - f.life) * 3), 0, Math.PI * 2); ctx.stroke();
    } else {
      ctx.globalAlpha = Math.min(1, f.life / 0.4);
      ctx.font = '900 ' + Math.round(34 * dpr) + 'px "PingFang HK", sans-serif';
      ctx.textAlign = 'center'; ctx.lineWidth = 6 * dpr; ctx.strokeStyle = '#fff';
      const yy = f.y - (0.8 - f.life) * 60 * dpr;
      ctx.strokeText(f.text, f.x, yy);
      ctx.fillStyle = '#ff3d6e'; ctx.fillText(f.text, f.x, yy);
    }
    ctx.globalAlpha = 1;
  }
  if (handVisible) {
    const map = mapper(video, canvas);
    (b.hands || []).forEach((lm) => {
      ctx.lineWidth = 4 * dpr; ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      for (const [i, j] of window.FingerCount.HAND_CONNECTIONS) {
        const a = map(lm[i]), c = map(lm[j]);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y); ctx.stroke();
      }
    });
    for (const p of b.pointers) {
      ctx.beginPath(); ctx.arc(p.x, p.y, 11 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 225, 77, 0.85)'; ctx.fill();
      ctx.lineWidth = 3 * dpr; ctx.strokeStyle = '#fff'; ctx.stroke();
    }
  }
}

function drawBalloon(ctx, bl, dpr) {
  const x = bl.x + (bl.dx || 0), y = bl.y, r = bl.r;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2 * dpr;
  ctx.beginPath(); ctx.moveTo(x, y + r * 1.25);
  ctx.quadraticCurveTo(x + r * 0.3, y + r * 1.8, x - r * 0.1, y + r * 2.4); ctx.stroke();
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.2);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.25, bl.color); g.addColorStop(1, shade(bl.color, -30));
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(x, y, r * 0.85, r, 0, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 3 * dpr; ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.stroke();
  ctx.fillStyle = shade(bl.color, -30);
  ctx.beginPath(); ctx.moveTo(x - r * 0.14, y + r * 1.02); ctx.lineTo(x + r * 0.14, y + r * 1.02); ctx.lineTo(x, y + r * 1.25); ctx.closePath(); ctx.fill();
  ctx.restore();
}
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v) => Math.max(0, Math.min(255, v + amt));
  return 'rgb(' + c(n >> 16) + ',' + c((n >> 8) & 255) + ',' + c(n & 255) + ')';
}

function finishBalloon() {
  const b = balloon;
  b.token++;
  closeCamera();
  const s = b.score;
  const stars = s >= 25 ? 3 : s >= 15 ? 2 : s >= 6 ? 1 : 0;
  $('result2-title').textContent = '⏰ 時間到！';
  $('result2-stars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  $('result2-score').textContent = s;
  $('result2-detail').innerHTML = '30 秒內爆咗 <b>' + s + '</b> 個氣球 🎈<br>用手篤爆：' + b.poppedByHand + ' 個' +
    (b.poppedByTap ? '　用手指撳爆：' + b.poppedByTap + ' 個' : '') + '<br>' +
    (stars === 3 ? '🏆 氣球高手！' : stars === 2 ? '👍 做得好！' : '💪 再玩多次，爆多啲！');
  resultKind = 'balloon';
  H().showScreen('result2');
  H().sfx.finish();
}

// 後備：見唔到手先可以用手指／滑鼠撳爆
function balloonTap(e) {
  const b = balloon;
  if (!b.active || b.pointers.length) return;
  const canvas = $('canvas-balloon');
  const rect = canvas.getBoundingClientRect();
  const dpr = canvas.width / rect.width;
  const x = (e.clientX - rect.left) * dpr, y = (e.clientY - rect.top) * dpr;
  for (let i = b.list.length - 1; i >= 0; i--) {
    const bl = b.list[i];
    if (Math.hypot(x - (bl.x + (bl.dx || 0)), y - bl.y) < bl.r * 1.25) { popBalloon(i, 'tap'); break; }
  }
}

// =====================================================================
//  🧍 全身動作跟住做
// =====================================================================
const POSE_ROUNDS = 8;
const POSE_HOLD = 1.5;
const POSE_LIMIT = 15;
const pose = {
  active: false, token: 0, round: 0, seq: [], score: 0, done: 0, results: [],
  holdStart: 0, holdProgress: 0, roundStart: 0, lastVideoTime: -1, matched: false, missSince: 0,
  lastResult: null, landmarks: null, holdLog: [],
};
let resultKind = 'balloon';

function makePoseSeq() {
  const ids = window.PoseCheck.POSES.map((p) => p.id);
  const seq = [];
  while (seq.length < POSE_ROUNDS) {
    const shuffled = ids.slice().sort(() => Math.random() - 0.5);
    for (const id of shuffled) { if (seq.length && seq[seq.length - 1] === id) continue; seq.push(id); if (seq.length >= POSE_ROUNDS) break; }
  }
  return seq;
}
const poseInfo = (id) => window.PoseCheck.POSES.find((p) => p.id === id);

function startPose() {
  pose.token++; pose.round = 0; pose.score = 0; pose.done = 0; pose.results = []; pose.holdLog = [];
  pose.seq = makePoseSeq();
  $('pose-total').textContent = POSE_ROUNDS;
  $('pose-score').textContent = '0';
  H().showScreen('pose');
  poseCountdown(pose.token);
}
async function poseCountdown(token) {
  pose.active = false;
  showPoseTarget(pose.seq[0]);
  const o = $('pose-msg');
  for (const t of ['退後少少，等鏡頭影到全身！', '3', '2', '1', '開始！']) {
    if (token !== pose.token || H().state.screen !== 'pose') { o.hidden = true; return; }
    $('pose-msg-text').textContent = t; o.hidden = false;
    H().sfx.tick();
    await new Promise((r) => setTimeout(r, t.length > 3 ? 1800 : 600));
  }
  o.hidden = true;
  if (token !== pose.token) return;
  nextPose();
}

function showPoseTarget(id) {
  const info = poseInfo(id);
  $('pose-name').textContent = info.name;
  $('pose-hint-text').textContent = info.hint;
  const c = $('pose-guide');
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  window.PoseCheck.drawFigure(ctx, id, c.width, c.height);
}
function setRing(p) {
  const c = $('pose-ring');
  const L = 2 * Math.PI * 50;
  c.style.strokeDasharray = L;
  c.style.strokeDashoffset = L * (1 - p);
  $('pose-ring-text').innerHTML = p > 0 ? '保持住！<br>' + Math.max(0, POSE_HOLD * (1 - p)).toFixed(1) + ' 秒' : '保持<br>' + POSE_HOLD + ' 秒';
}

function nextPose() {
  if (pose.round >= POSE_ROUNDS) return finishPose();
  pose.token++;
  showPoseTarget(pose.seq[pose.round]);
  $('pose-round').textContent = pose.round + 1;
  $('pose-score').textContent = pose.score;
  $('pose-flash').hidden = true;
  pose.holdStart = 0; pose.holdProgress = 0; pose.matched = false; pose.missSince = 0;
  setRing(0);
  pose.roundStart = performance.now();
  pose.active = true;
}

function poseFrame(now) {
  const video = $('video-pose'), canvas = $('overlay-pose'), ctx = canvas.getContext('2d');
  const dpr = fitCanvas(canvas);
  if (poseLm && video.readyState >= 2 && video.currentTime !== pose.lastVideoTime) {
    pose.lastVideoTime = video.currentTime;
    try {
      const res = poseLm.detectForVideo(video, performance.now());
      pose.landmarks = (res.landmarks && res.landmarks[0]) || null;
      pose.lastResult = pose.landmarks ? window.PoseCheck.classify(pose.landmarks) : null;
    } catch (e) { console.warn(e); }
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const lm = pose.landmarks;
  const r = pose.lastResult;
  const target = pose.seq[pose.round];
  if (lm) {
    const map = mapper(video, canvas);
    const ok = r && r.matches && r.matches.includes(target);
    ctx.lineWidth = 6 * dpr; ctx.strokeStyle = ok ? 'rgba(61, 220, 151, 0.95)' : 'rgba(255,255,255,0.85)'; ctx.lineCap = 'round';
    for (const [i, j] of window.PoseCheck.POSE_CONNECTIONS) {
      const a = map(lm[i]), b = map(lm[j]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    for (const i of [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
      const a = map(lm[i]);
      ctx.beginPath(); ctx.arc(a.x, a.y, 7 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = ok ? '#3ddc97' : '#ffd166'; ctx.fill();
    }
  }

  const hint = $('pose-hint');
  if (!lm || !r || !r.visible) { hint.hidden = false; hint.textContent = '🧍 請企喺鏡頭前面，等鏡頭見到你'; }
  else if (!r.legsSeen) { hint.hidden = false; hint.textContent = '🧍 請退後少少，等鏡頭影到你全身（包括對腳）'; }
  else hint.hidden = true;

  if (!pose.active) return;
  const match = !!(r && r.visible && r.matches && r.matches.includes(target));

  if (match) {
    if (!pose.matched) { pose.matched = true; pose.holdStart = now; pose.matchAt = now; }
    pose.holdProgress = Math.min(1, (now - pose.holdStart) / 1000 / POSE_HOLD);
    pose.missSince = 0;
  } else if (pose.matched) {
    if (!pose.missSince) pose.missSince = now;
    if (now - pose.missSince > 250) { pose.matched = false; pose.holdStart = 0; pose.holdProgress = 0; }
  }
  setRing(pose.holdProgress);

  const st = $('pose-status');
  if (match && pose.matched) st.textContent = '✅ 做啱喇！保持住…';
  else if (r && r.visible && r.pose) st.textContent = '而家見到：' + poseInfo(r.pose).name;
  else st.textContent = '跟住做：' + poseInfo(target).name;
  st.className = 'pose-status' + (match ? ' ok' : '');

  const elapsed = (now - pose.roundStart) / 1000;
  pose.timeLeft = Math.max(0, POSE_LIMIT - elapsed);
  if (match && pose.matched && pose.holdProgress >= 1) {
    pose.holdLog.push({ target, heldMs: Math.round(now - pose.holdStart) });
    return endPose(true);
  }
  if (elapsed >= POSE_LIMIT) return endPose(false);
}

async function endPose(ok) {
  pose.active = false;
  const token = pose.token;
  const flash = $('pose-flash');
  if (ok) {
    pose.done++; pose.score += 10;
    flash.textContent = '🌟'; flash.hidden = false;
    $('pose-status').textContent = '🎉 成功！+10';
    H().sfx.correct();
  } else {
    flash.textContent = '⏰'; flash.hidden = false;
    $('pose-status').textContent = '⏰ 下一個動作！';
    H().sfx.wrong();
  }
  pose.results.push({ target: pose.seq[pose.round], ok });
  $('pose-score').textContent = pose.score;
  pose.round++;
  await new Promise((r) => setTimeout(r, 1400));
  if (token !== pose.token || H().state.screen !== 'pose') return;
  nextPose();
}

function finishPose() {
  pose.active = false;
  closeCamera();
  const c = pose.done;
  const stars = c >= 7 ? 3 : c >= 5 ? 2 : c >= 3 ? 1 : 0;
  $('result2-title').textContent = '🧍 全部動作完成！';
  $('result2-stars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  $('result2-score').textContent = pose.score;
  $('result2-detail').innerHTML = '完成 <b>' + c + '</b> / ' + POSE_ROUNDS + ' 個動作<br>' +
    (stars === 3 ? '🏆 動作大師！' : stars === 2 ? '👍 做得好！' : '💪 再試多次！');
  resultKind = 'pose';
  H().showScreen('result2');
  H().sfx.finish();
}

function frame(now) {
  requestAnimationFrame(frame);
  const scr = window.HFG && window.HFG.state.screen;
  if (scr === 'balloon') balloonFrame(now);
  else if (scr === 'pose') poseFrame(now);
}

ready().then(() => {
  $('btn-balloon').addEventListener('click', () => { H().sfx.click(); enter('balloon'); });
  $('btn-pose').addEventListener('click', () => { H().sfx.click(); enter('pose'); });
  $('btn-balloon-home').addEventListener('click', () => { H().sfx.click(); goHome(); });
  $('btn-pose-home').addEventListener('click', () => { H().sfx.click(); goHome(); });
  $('btn-result2-home').addEventListener('click', () => { H().sfx.click(); goHome(); });
  $('btn-again2').addEventListener('click', () => { H().sfx.click(); enter(resultKind); });
  $('canvas-balloon').addEventListener('pointerdown', balloonTap);
  $('btn-error-retry').addEventListener('click', (e) => {
    if (pending) { e.stopImmediatePropagation(); H().sfx.click(); enter(pending); }
  }, true);
  for (const id of ['btn-start', 'btn-practice', 'btn-again']) $(id).addEventListener('click', () => { pending = null; }, true);
  requestAnimationFrame(frame);
  window.__games2 = { balloon, pose, get handLm() { return handLm; }, get poseLm() { return poseLm; }, enter, POSE_HOLD, BALLOON_TIME };
});
