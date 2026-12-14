// 手指魔法大挑戰 — 鏡頭手部追蹤遊戲
const VERSION = '20261214-games3';
const MP_VERSION = '1.4.0';

const $ = (id) => document.getElementById(id);
const video = $('video'), overlay = $('overlay'), octx = overlay.getContext('2d');

const TOTAL_ROUNDS = 10;
const ROUND_TIME = 8.0;       // 每回合秒數
const HOLD_TIME = 0.9;        // 要保持幾耐先算答啱
const STABLE_MS = 120;        // 偵測結果要穩定咁耐先採用

const state = {
  screen: 'home', mode: null, running: false,
  stream: null, landmarker: null, loadingModel: null, lastVideoTime: -1,
  raw: null, candidate: null, candidateSince: 0, stable: null, // stable: {count, fingers, hands}
  round: 0, targets: [], score: 0, combo: 0, bestCombo: 0, correct: 0, results: [],
  roundStart: 0, roundActive: false, holdStart: 0, holdProgress: 0, roundToken: 0,
  sound: true, rafId: 0,
};

// ---------- 防止 iPad 縮放 ----------
['gesturestart', 'gesturechange', 'gestureend'].forEach((ev) =>
  document.addEventListener(ev, (e) => e.preventDefault(), { passive: false }));
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
document.addEventListener('dblclick', (e) => e.preventDefault());

// ---------- 聲音 ----------
let audioCtx = null;
function tone(freq, dur, type = 'sine', delay = 0, vol = 0.25) {
  if (!state.sound) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const t = audioCtx.currentTime + delay;
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start(t); o.stop(t + dur + 0.05);
  } catch (e) { /* 冇聲音都照玩 */ }
}
const sfx = {
  correct: () => { tone(660, 0.15, 'triangle'); tone(880, 0.15, 'triangle', 0.12); tone(1320, 0.3, 'triangle', 0.24); },
  wrong: () => { tone(220, 0.35, 'sawtooth', 0, 0.12); },
  tick: () => tone(520, 0.08, 'square', 0, 0.08),
  finish: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 'triangle', i * 0.16)); },
  click: () => tone(740, 0.06, 'square', 0, 0.08),
};

// ---------- 畫面切換 ----------
function showScreen(name) {
  state.screen = name;
  document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
  $('screen-' + name).classList.add('active');
}

// ---------- 載入 MediaPipe ----------
function setLoad(msg) { $('load-status').textContent = msg; }

async function createLandmarker() {
  if (state.landmarker) return state.landmarker;
  if (state.loadingModel) return state.loadingModel;
  state.loadingModel = (async () => {
    const sources = [
      { name: '內置', lib: './vendor/tasks-vision/vision_bundle.mjs', wasm: new URL('./vendor/tasks-vision/wasm', location.href).href, model: './models/hand_landmarker.task' },
      { name: '網上後備', lib: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@' + MP_VERSION + '/vision_bundle.mjs', wasm: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@' + MP_VERSION + '/wasm', model: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task' },
    ];
    let lastErr = null;
    for (const s of sources) {
      try {
        setLoad('載入緊手部追蹤（' + s.name + '）…');
        const vision = await import(s.lib);
        const fileset = await vision.FilesetResolver.forVisionTasks(s.wasm);
        const opts = (delegate) => ({
          baseOptions: { modelAssetPath: s.model, delegate },
          runningMode: 'VIDEO', numHands: 2,
          minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5,
        });
        let lm;
        try { lm = await vision.HandLandmarker.createFromOptions(fileset, opts('GPU')); }
        catch (e) { lm = await vision.HandLandmarker.createFromOptions(fileset, opts('CPU')); }
        state.landmarker = lm;
        state.modelSource = s.name;
        setLoad('✅ 手部追蹤已準備好');
        return lm;
      } catch (e) { lastErr = e; console.warn('load failed', s.name, e); }
    }
    state.loadingModel = null;
    throw lastErr || new Error('model load failed');
  })();
  return state.loadingModel;
}

// ---------- 鏡頭 ----------
function cameraErrorInfo(err) {
  const name = err && err.name;
  if (!window.isSecureContext) return ['需要安全連線', '鏡頭只可以喺 https 網址或者本機使用。請用 https 網址開啟呢個遊戲。'];
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return ['呢個瀏覽器唔支援鏡頭', '請改用 Safari、Chrome 或 Edge 最新版本開啟遊戲。'];
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError')
    return ['未獲准使用鏡頭', '瀏覽器拒絕咗使用鏡頭。請喺網址列旁邊嘅設定（或 iPad「設定」→ Safari → 相機）允許使用相機，然後撳「再試一次」。'];
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError')
    return ['搵唔到鏡頭', '呢部裝置似乎冇鏡頭，或者鏡頭未連接。請用有前鏡頭嘅 iPad、平板電腦或電腦。'];
  if (name === 'NotReadableError' || name === 'TrackStartError')
    return ['鏡頭被佔用', '鏡頭可能正被其他程式或網頁使用。請關閉其他用緊鏡頭嘅程式，然後再試一次。'];
  return ['未能開啟鏡頭', '開啟鏡頭時出現問題：' + ((err && (err.message || err.name)) || '未知錯誤') + '。請再試一次。'];
}

function showError(title, text) {
  $('error-title').textContent = title;
  $('error-text').textContent = text;
  $('modal-error').hidden = false;
}

async function startCamera() {
  if (state.stream && state.stream.active) return;
  if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    const e = new Error('unsupported'); e.name = 'NotSupportedError'; throw e;
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
  });
  state.stream = stream;
  video.srcObject = stream;
  await new Promise((res) => {
    if (video.readyState >= 2) return res();
    video.onloadedmetadata = () => res();
  });
  await video.play().catch(() => {});
}

function stopCamera() {
  if (state.stream) { state.stream.getTracks().forEach((t) => t.stop()); state.stream = null; }
  video.srcObject = null;
}

// ---------- 偵測迴圈 ----------
function resizeOverlay() {
  const w = overlay.clientWidth, h = overlay.clientHeight;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (overlay.width !== Math.round(w * dpr) || overlay.height !== Math.round(h * dpr)) {
    overlay.width = Math.round(w * dpr); overlay.height = Math.round(h * dpr);
  }
}

// object-fit: cover 對應：將影片座標轉做畫布座標
function coverMap() {
  const cw = overlay.width, ch = overlay.height;
  const vw = video.videoWidth || 640, vh = video.videoHeight || 480;
  const s = Math.max(cw / vw, ch / vh);
  return { s, ox: (cw - vw * s) / 2, oy: (ch - vh * s) / 2, vw, vh };
}

function drawHands(hands, analysis) {
  resizeOverlay();
  octx.clearRect(0, 0, overlay.width, overlay.height);
  if (!hands || !hands.length) return;
  const { s, ox, oy, vw, vh } = coverMap();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const P = (p) => [ox + p.x * vw * s, oy + p.y * vh * s];
  hands.forEach((lm) => {
    const a = window.FingerCount.analyzeHand(lm);
    octx.lineWidth = 5 * dpr; octx.strokeStyle = 'rgba(255,255,255,0.9)'; octx.lineCap = 'round';
    for (const [i, j] of window.FingerCount.HAND_CONNECTIONS) {
      const [x1, y1] = P(lm[i]), [x2, y2] = P(lm[j]);
      octx.beginPath(); octx.moveTo(x1, y1); octx.lineTo(x2, y2); octx.stroke();
    }
    const tips = { 4: 'thumb', 8: 'index', 12: 'middle', 16: 'ring', 20: 'pinky' };
    lm.forEach((p, i) => {
      const [x, y] = P(p);
      const isTip = i in tips;
      const up = isTip && a.fingers[tips[i]];
      octx.beginPath();
      octx.arc(x, y, (isTip ? (up ? 13 : 9) : 6) * dpr, 0, Math.PI * 2);
      octx.fillStyle = isTip ? (up ? '#ffe14d' : '#ff5e7a') : '#4dd2ff';
      octx.fill();
      octx.lineWidth = 3 * dpr; octx.strokeStyle = '#fff'; octx.stroke();
    });
  });
}

function setReadout(a) {
  const hands = a ? a.hands : 0;
  const text = window.FingerCount.label(a ? a.count : null, hands);
  const cls = a && a.count === 1 ? 'one' : a && a.count === 2 ? 'two' : '';
  const r = $('cam-readout');
  r.textContent = text; r.className = 'cam-readout ' + cls;
  $('no-hand').hidden = !!a;
  if (state.mode === 'practice') {
    const b = $('big-readout');
    b.textContent = text; b.className = 'big-readout ' + cls;
    document.querySelectorAll('#finger-list span').forEach((el) => {
      el.classList.toggle('up', !!(a && a.fingers[el.dataset.f]));
    });
  }
}

function onDetection(hands, now) {
  const a = window.FingerCount.analyzeHands(hands);
  state.raw = a;
  state.lastHands = hands;
  drawHands(hands, a);
  // 穩定化：結果要維持 STABLE_MS 先更新
  const key = a ? a.count + '/' + a.hands : 'none';
  if (key !== state.candidate) { state.candidate = key; state.candidateSince = now; }
  if (now - state.candidateSince >= STABLE_MS || state.stable === null) {
    state.stable = a;
    setReadout(a);
  }
}

function loop(now) {
  state.rafId = requestAnimationFrame(loop);
  if (state.screen !== 'play') return;
  if (state.landmarker && video.readyState >= 2 && video.currentTime !== state.lastVideoTime) {
    state.lastVideoTime = video.currentTime;
    try {
      const res = state.landmarker.detectForVideo(video, performance.now());
      onDetection(res.landmarks || [], now);
    } catch (e) { console.warn(e); }
  }
  if (state.mode === 'game' && state.roundActive) updateRound(now);
}

// ---------- 挑戰模式 ----------
function makeTargets() {
  const arr = [];
  for (let i = 0; i < TOTAL_ROUNDS; i++) arr.push(i % 2 === 0 ? 1 : 2);
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}

function startGame() {
  state.mode = 'game';
  state.round = 0; state.score = 0; state.combo = 0; state.bestCombo = 0; state.correct = 0; state.results = [];
  state.targets = makeTargets();
  $('hud').style.display = '';
  $('mode-title').style.display = 'none';
  $('panel-game').style.display = '';
  $('panel-practice').style.display = 'none';
  $('hud-total').textContent = TOTAL_ROUNDS;
  updateHud();
  showScreen('play');
  countdown();
}

function updateHud() {
  $('hud-round').textContent = Math.min(state.round + 1, TOTAL_ROUNDS);
  $('hud-score').textContent = state.score;
  $('hud-combo').textContent = state.combo;
}

function showMsg(text, ms) {
  const o = $('overlay-msg');
  $('overlay-msg-text').textContent = text;
  o.hidden = false;
  return new Promise((res) => setTimeout(() => { o.hidden = true; res(); }, ms));
}

async function countdown() {
  const token = ++state.roundToken;
  state.roundActive = false;
  setPrompt(state.targets[0]);
  for (const t of ['準備好未？', '3', '2', '1', '開始！']) {
    if (token !== state.roundToken || state.screen !== 'play') return;
    sfx.tick();
    await showMsg(t, t === '準備好未？' ? 1100 : 650);
  }
  if (token !== state.roundToken) return;
  nextRound();
}

function setPrompt(n) {
  $('prompt-num').textContent = n;
  $('prompt-emoji').textContent = n === 1 ? '☝️' : '✌️';
  $('prompt').classList.toggle('two', n === 2);
}

function nextRound() {
  if (state.round >= TOTAL_ROUNDS) return finishGame();
  const token = ++state.roundToken;
  setPrompt(state.targets[state.round]);
  $('feedback').textContent = ''; $('feedback').className = 'feedback';
  $('flash').hidden = true;
  $('hold-fill').style.width = '0%';
  state.holdStart = 0; state.holdProgress = 0;
  state.roundStart = performance.now();
  state.roundActive = true;
  state.activeToken = token;
  updateHud();
}

function updateRound(now) {
  const target = state.targets[state.round];
  const elapsed = (now - state.roundStart) / 1000;
  const left = Math.max(0, ROUND_TIME - elapsed);
  $('timer-fill').style.width = (left / ROUND_TIME * 100) + '%';
  $('timer-text').textContent = left.toFixed(1);

  const a = state.stable;
  const match = a && a.hands > 0 && a.count === target;
  if (match) {
    if (!state.holdStart) state.holdStart = now;
    state.holdProgress = Math.min(1, (now - state.holdStart) / 1000 / HOLD_TIME);
  } else {
    state.holdStart = 0;
    state.holdProgress = Math.max(0, state.holdProgress - 0.08);
  }
  $('hold-fill').style.width = (state.holdProgress * 100) + '%';

  if (match && state.holdProgress >= 1) return endRound(true, elapsed);
  if (left <= 0) return endRound(false, elapsed);
}

async function endRound(ok, elapsed) {
  state.roundActive = false;
  const token = state.activeToken;
  const target = state.targets[state.round];
  const flash = $('flash');
  if (ok) {
    state.combo++; state.bestCombo = Math.max(state.bestCombo, state.combo); state.correct++;
    const bonus = state.combo >= 3 ? 5 : 0;
    const speed = elapsed < 3.5 ? 5 : 0;
    const pts = 10 + bonus + speed;
    state.score += pts;
    $('feedback').textContent = '✅ 答啱！+' + pts + (state.combo >= 3 ? ' 🔥' + state.combo + ' 連中' : '');
    $('feedback').className = 'feedback good';
    flash.textContent = ['🎉', '⭐', '🌟', '👏'][Math.floor(Math.random() * 4)];
    flash.hidden = false;
    sfx.correct();
  } else {
    state.combo = 0;
    $('feedback').textContent = '⏰ 時間到！答案係 ' + target + ' 隻手指';
    $('feedback').className = 'feedback bad';
    flash.textContent = '⏰';
    flash.hidden = false;
    sfx.wrong();
  }
  state.results.push({ target, ok });
  updateHud();
  state.round++;
  await new Promise((r) => setTimeout(r, 1300));
  if (token !== state.activeToken || state.screen !== 'play') return;
  nextRound();
}

function finishGame() {
  state.roundActive = false;
  stopCamera();
  const c = state.correct;
  const stars = c >= 9 ? 3 : c >= 6 ? 2 : c >= 3 ? 1 : 0;
  $('result-stars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  $('result-score').textContent = state.score;
  $('result-detail').innerHTML = '答啱 <b>' + c + '</b> / ' + TOTAL_ROUNDS + ' 回合<br>最長連續答啱：' + state.bestCombo + ' 次<br>' +
    (stars === 3 ? '🏆 太犀利喇！' : stars === 2 ? '👍 做得好，再試多次！' : '💪 繼續練習，你會做得更好！');
  $('result-title').textContent = '挑戰完成！';
  showScreen('result');
  sfx.finish();
}

// ---------- 練習模式 ----------
function startPractice() {
  state.mode = 'practice';
  $('hud').style.display = 'none';
  $('mode-title').style.display = '';
  $('mode-title').textContent = '🔍 自由練習';
  $('panel-game').style.display = 'none';
  $('panel-practice').style.display = '';
  showScreen('play');
}

function goHome() {
  state.roundToken++; state.roundActive = false;
  $('overlay-msg').hidden = true;
  stopCamera();
  state.stable = null; state.candidate = null;
  showScreen('home');
}

async function enterMode(mode) {
  $('modal-error').hidden = true;
  state.pendingMode = mode;
  state.lastFingerMode = mode;
  state.stable = null; state.candidate = null;
  setReadout(null);
  try {
    setLoad('開啟緊鏡頭…');
    const camP = startCamera();
    const modelP = createLandmarker();
    await camP;
    if (mode === 'game') startGame(); else startPractice();
    await modelP;
  } catch (err) {
    console.warn(err);
    stopCamera();
    if (state.screen === 'play') showScreen('home');
    if (err && /model|fetch|import|wasm|network/i.test(String(err.message || err)) && err.name !== 'NotAllowedError' && err.name !== 'NotFoundError') {
      showError('未能載入手部追蹤', '下載手部追蹤程式時出現問題，請檢查網絡連線，然後撳「再試一次」。');
    } else {
      const [t, m] = cameraErrorInfo(err);
      showError(t, m);
    }
    setLoad('');
  }
}

// ---------- 按鈕 ----------
$('btn-start').addEventListener('click', () => { sfx.click(); enterMode('game'); });
$('btn-practice').addEventListener('click', () => { sfx.click(); enterMode('practice'); });
$('btn-home').addEventListener('click', () => { sfx.click(); goHome(); });
$('btn-again').addEventListener('click', () => { sfx.click(); enterMode(state.lastFingerMode || 'game'); });
$('btn-result-home').addEventListener('click', () => { sfx.click(); goHome(); });
$('btn-help').addEventListener('click', () => { sfx.click(); $('modal-help').hidden = false; });
$('btn-help-close').addEventListener('click', () => { sfx.click(); $('modal-help').hidden = true; });
$('btn-error-retry').addEventListener('click', () => { sfx.click(); enterMode(state.pendingMode || 'practice'); });
$('btn-error-home').addEventListener('click', () => { sfx.click(); $('modal-error').hidden = true; goHome(); });
$('btn-sound').addEventListener('click', () => {
  state.sound = !state.sound;
  $('btn-sound').textContent = state.sound ? '🔊 聲音：開' : '🔇 聲音：關';
  sfx.click();
});

$('version-label').textContent = '版本 ' + VERSION;
window.addEventListener('resize', resizeOverlay);

// 預先下載模型
createLandmarker().catch(() => setLoad('⚠️ 手部追蹤載入失敗，開始時會再試'));
requestAnimationFrame(loop);

// 測試用
window.__fingerGame = { state, VERSION, onDetection, setReadout };

// 俾 games2.js（篤爆氣球、全身動作）共用
window.HFG = { state, sfx, tone, startCamera, stopCamera, showScreen, cameraErrorInfo, showError, setLoad, VERSION };
