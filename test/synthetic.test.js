// 用合成嘅 21 點手部關節資料測試手指計數
require('../fingers.js');
const FC = globalThis.FingerCount;

function rot(p, deg, c = [0.5, 0.55]) {
  const a = deg * Math.PI / 180, dx = p.x - c[0], dy = p.y - c[1];
  return { x: c[0] + dx * Math.cos(a) - dy * Math.sin(a), y: c[1] + dx * Math.sin(a) + dy * Math.cos(a), z: p.z || 0 };
}

// ext: {thumb,index,middle,ring,pinky}
function makeHand(ext, { rotDeg = 0, mirror = false, scale = 1 } = {}) {
  const lm = new Array(21);
  const P = (x, y) => ({ x: 0.5 + (x - 0.5) * scale, y: 0.55 + (y - 0.55) * scale, z: 0 });
  lm[0] = P(0.50, 0.90);
  // thumb
  if (ext.thumb) { lm[1] = P(0.42, 0.82); lm[2] = P(0.35, 0.75); lm[3] = P(0.29, 0.69); lm[4] = P(0.23, 0.63); }
  else if (ext.index || ext.middle) { lm[1] = P(0.42, 0.82); lm[2] = P(0.37, 0.74); lm[3] = P(0.38, 0.66); lm[4] = P(0.39, 0.60); } // 拇指沿住食指摺埋
  else { lm[1] = P(0.42, 0.82); lm[2] = P(0.36, 0.74); lm[3] = P(0.40, 0.66); lm[4] = P(0.47, 0.63); } // 拇指摺喺手掌前面
  const cols = { index: [5, 0.40], middle: [9, 0.48], ring: [13, 0.56], pinky: [17, 0.63] };
  for (const k of Object.keys(cols)) {
    const [b, x] = cols[k];
    const xx = k === 'pinky' ? x : x;
    if (ext[k]) {
      lm[b] = P(xx, 0.62); lm[b + 1] = P(xx, 0.52); lm[b + 2] = P(xx, 0.45); lm[b + 3] = P(xx, 0.38);
    } else { // 摺埋：指尖彎返落嚟貼近手掌
      lm[b] = P(xx, 0.62); lm[b + 1] = P(xx, 0.53); lm[b + 2] = P(xx, 0.585); lm[b + 3] = P(xx, 0.65);
    }
  }
  let out = lm.map((p) => mirror ? { ...p, x: 1 - p.x } : p);
  if (rotDeg) out = out.map((p) => rot(p, rotDeg));
  return out;
}

const cases = [
  ['拳頭', {}, 0],
  ['1：淨係食指', { index: true }, 1],
  ['1：淨係拇指', { thumb: true }, 1],
  ['1：淨係中指', { middle: true }, 1],
  ['2：食指+中指（V）', { index: true, middle: true }, 2],
  ['2：拇指+食指+中指', { thumb: true, index: true, middle: true }, 2],
  ['1：拇指+食指（拇指唔計，因為有食指伸直）', { thumb: true, index: true }, 1],
  ['3：食指+中指+無名指', { index: true, middle: true, ring: true }, 3],
  ['4：四隻手指冇拇指', { index: true, middle: true, ring: true, pinky: true }, 4],
  ['5：打開手掌', { thumb: true, index: true, middle: true, ring: true, pinky: true }, 5],
];
let pass = 0, fail = 0; const lines = [];
for (const [name, ext, want] of cases) {
  for (const v of [{}, { rotDeg: 90 }, { rotDeg: 180 }, { rotDeg: -60 }, { mirror: true }, { scale: 0.5 }, { mirror: true, rotDeg: 135 }]) {
    const got = FC.analyzeHand(makeHand(ext, v)).count;
    const ok = got === want; ok ? pass++ : fail++;
    lines.push((ok ? 'PASS' : 'FAIL') + '  ' + name + '  變化=' + JSON.stringify(v) + '  預期=' + want + '  結果=' + got);
  }
}
// 兩隻手：揀手指較多嗰隻
const two = FC.analyzeHands([makeHand({ index: true }), makeHand({ index: true, middle: true })]);
const ok2 = two.count === 2 && two.hands === 2; ok2 ? pass++ : fail++;
lines.push((ok2 ? 'PASS' : 'FAIL') + '  兩隻手（1 同 2）→ 結果=' + two.count + '，手數=' + two.hands);
const none = FC.analyzeHands([]);
const ok3 = none === null; ok3 ? pass++ : fail++;
lines.push((ok3 ? 'PASS' : 'FAIL') + '  冇手 → ' + none);
lines.push('合計：PASS ' + pass + '，FAIL ' + fail);
console.log(lines.join('\n'));
process.exit(fail ? 1 : 0);
