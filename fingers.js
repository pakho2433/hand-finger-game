/* 手指計數：由 MediaPipe 21 個手部關節點判斷每隻手指係咪伸直。
   用距離／角度計算，所以手打側、打橫、倒轉都適用。 */
(function (root) {
  'use strict';
  const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: (a.z || 0) - (b.z || 0) });
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const len = (a) => Math.sqrt(dot(a, a));
  const dist = (a, b) => len(sub(a, b));
  function angle(a, b, c) { // 喺 b 點嘅角度（度）
    const u = sub(a, b), v = sub(c, b);
    const d = len(u) * len(v);
    if (!d) return 0;
    return Math.acos(Math.max(-1, Math.min(1, dot(u, v) / d))) * 180 / Math.PI;
  }

  const FINGERS = [
    { name: 'index',  mcp: 5,  pip: 6,  dip: 7,  tip: 8 },
    { name: 'middle', mcp: 9,  pip: 10, dip: 11, tip: 12 },
    { name: 'ring',   mcp: 13, pip: 14, dip: 15, tip: 16 },
    { name: 'pinky',  mcp: 17, pip: 18, dip: 19, tip: 20 },
  ];

  // 四隻手指：PIP 關節要直（>150°），而且指尖離手腕要明顯遠過 PIP 關節
  function fingerExtended(lm, f) {
    const pipAngle = angle(lm[f.mcp], lm[f.pip], lm[f.tip]);
    const reach = dist(lm[f.tip], lm[0]) / Math.max(1e-6, dist(lm[f.pip], lm[0]));
    return { up: pipAngle > 150 && reach > 1.12, pipAngle, reach };
  }

  // 拇指：IP 關節要直，而且拇指尖要離開食指根部（手掌大小做比例）
  function thumbExtended(lm) {
    const palm = Math.max(1e-6, dist(lm[0], lm[9]));
    const ipAngle = angle(lm[2], lm[3], lm[4]);
    const spread = dist(lm[4], lm[5]) / palm;
    const tipFar = dist(lm[4], lm[9]) / palm;
    return { up: ipAngle > 145 && spread > 0.45, ipAngle, spread };
  }

  function analyzeHand(lm) {
    const fingers = {};
    let count = 0;
    const t = thumbExtended(lm);
    fingers.thumb = t.up;
    let four = 0;
    for (const f of FINGERS) {
      const r = fingerExtended(lm, f);
      fingers[f.name] = r.up;
      if (r.up) four++;
    }
    // 拇指：得拇指伸直（例如「讚好」）先當 1 隻；
    // 如果有其他手指伸直，拇指唔計（小朋友舉 1 隻手指時拇指好多時都會伸埋出嚟）；
    // 五隻手指全部打開（手掌）就計埋拇指 = 5。
    if (four === 0) count = t.up ? 1 : 0;
    else if (four === 4 && t.up) count = 5;
    else count = four;
    return { count, fingers, four };
  }

  // 多隻手：揀手指最多嗰隻
  function analyzeHands(list) {
    if (!list || !list.length) return null;
    let best = null;
    for (const lm of list) {
      const a = analyzeHand(lm);
      if (!best || a.count > best.count) best = a;
    }
    best.hands = list.length;
    return best;
  }

  function label(count, hands) {
    if (hands === 0 || count == null) return '未見到手';
    if (count === 0) return '拳頭（0 隻手指）';
    return count + ' 隻手指';
  }

  const HAND_CONNECTIONS = [
    [0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],
    [9,13],[13,14],[14,15],[15,16],[13,17],[0,17],[17,18],[18,19],[19,20]
  ];

  root.FingerCount = { analyzeHand, analyzeHands, label, HAND_CONNECTIONS, _angle: angle };
})(typeof window !== 'undefined' ? window : globalThis);
