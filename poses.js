/* 全身動作判斷：用 MediaPipe Pose 33 個身體點判斷學生做緊邊個動作。
   所有判斷都用身體比例（膊頭闊度、上身長度），所以企遠啲、近啲都適用。 */
(function (root) {
  'use strict';
  const P = { NOSE: 0, L_SH: 11, R_SH: 12, L_EL: 13, R_EL: 14, L_WR: 15, R_WR: 16,
    L_HIP: 23, R_HIP: 24, L_KN: 25, R_KN: 26, L_AN: 27, R_AN: 28 };
  const d = (a, b) => Math.hypot(a.x - b.x, (a.y - b.y));
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, visibility: Math.min(a.visibility ?? 1, b.visibility ?? 1) });
  const vis = (p) => (p && p.visibility != null) ? p.visibility : 1;

  const POSES = [
    { id: 'arms_up',  name: '雙手舉高', emoji: '🙌', hint: '雙手向上伸直，高過頭' },
    { id: 't_pose',   name: '雙手平舉', emoji: '🙆', hint: '雙手向左右兩邊打橫伸直' },
    { id: 'one_leg',  name: '單腳企',   emoji: '🦩', hint: '提起一隻腳，用另一隻腳企穩' },
    { id: 'hips',     name: '雙手叉腰', emoji: '🦸', hint: '兩隻手放喺腰兩邊，手踭向外' },
    { id: 'squat',    name: '蹲低',     emoji: '🧎', hint: '慢慢蹲低，保持平衡' },
  ];

  function features(lm) {
    const ls = lm[P.L_SH], rs = lm[P.R_SH], lh = lm[P.L_HIP], rh = lm[P.R_HIP];
    const sh = mid(ls, rs), hip = mid(lh, rh);
    const sw = Math.max(1e-4, d(ls, rs));
    const torso = Math.max(1e-4, Math.abs(hip.y - sh.y));
    const la = lm[P.L_AN], ra = lm[P.R_AN], lk = lm[P.L_KN], rk = lm[P.R_KN];
    const lw = lm[P.L_WR], rw = lm[P.R_WR], le = lm[P.L_EL], re = lm[P.R_EL];
    const legLen = Math.max(d(lh, lk) + d(lk, la), d(rh, rk) + d(rk, ra));
    return {
      sw, torso, sh, hip,
      // 手腕比膊頭高幾多（正數 = 高過膊頭），用上身長度做單位
      wrUpL: (ls.y - lw.y) / torso, wrUpR: (rs.y - rw.y) / torso,
      // 手腕向外離開膊頭幾遠（橫向），用膊頭闊度做單位
      wrOutL: Math.abs(lw.x - sh.x) / sw, wrOutR: Math.abs(rw.x - sh.x) / sw,
      // 手腕同膊頭嘅高度差（絕對值）
      wrLevelL: Math.abs(lw.y - ls.y) / torso, wrLevelR: Math.abs(rw.y - rs.y) / torso,
      // 手腕離同邊髖關節幾遠
      wrHipL: d(lw, lh) / torso, wrHipR: d(rw, rh) / torso,
      // 手踭向外幾多
      elOutL: Math.abs(le.x - sh.x) / sw, elOutR: Math.abs(re.x - sh.x) / sw,
      // 兩隻腳眼高度差，用腳長度做單位
      ankleDiff: Math.abs(la.y - ra.y) / Math.max(1e-4, legLen),
      kneeDiff: Math.abs(lk.y - rk.y) / Math.max(1e-4, legLen),
      // 髖關節到腳眼嘅垂直距離 / 腳長度（企直 ≈ 1，蹲低會細）
      hipAnkle: (Math.min(la.y, ra.y) - hip.y) / Math.max(1e-4, legLen),
      // 企直嗰隻腳：髖關節到較低嗰隻腳眼
      hipStandAnkle: (Math.max(la.y, ra.y) - hip.y) / Math.max(1e-4, legLen),
      // 膝頭彎曲：髖-膝-腳眼角度
      kneeAngleL: angle(lh, lk, la), kneeAngleR: angle(rh, rk, ra),
      legsVis: Math.min(vis(la), vis(ra), vis(lk), vis(rk), vis(lh), vis(rh)),
      ankleVis: Math.min(vis(la), vis(ra)),
      armsVis: Math.min(vis(lw), vis(rw), vis(ls), vis(rs)),
      upperVis: Math.min(vis(ls), vis(rs), vis(lh), vis(rh)),
    };
  }
  function angle(a, b, c) {
    const u = { x: a.x - b.x, y: a.y - b.y }, v = { x: c.x - b.x, y: c.y - b.y };
    const n = Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y);
    if (!n) return 180;
    return Math.acos(Math.max(-1, Math.min(1, (u.x * v.x + u.y * v.y) / n))) * 180 / Math.PI;
  }

  function classify(lm) {
    if (!lm || lm.length < 29) return { pose: null, visible: false, reason: '未見到人' };
    const f = features(lm);
    if (f.upperVis < 0.5) return { pose: null, visible: false, reason: '未見到人', f };
    const legsSeen = Math.min(f.ankleVis, vis(lm[P.L_HIP]), vis(lm[P.R_HIP])) >= 0.3;
    const scores = {};

    // 雙手舉高：兩隻手腕都明顯高過膊頭
    scores.arms_up = (f.wrUpL > 0.35 && f.wrUpR > 0.35) ? Math.min(f.wrUpL, f.wrUpR) : 0;
    // 雙手平舉：手腕同膊頭差唔多高，而且向外伸遠
    scores.t_pose = (f.wrLevelL < 0.32 && f.wrLevelR < 0.32 && f.wrOutL > 1.15 && f.wrOutR > 1.15 && f.wrUpL < 0.35 && f.wrUpR < 0.35)
      ? Math.min(f.wrOutL, f.wrOutR) : 0;
    // 雙手叉腰：手腕喺髖關節附近，手踭向外
    // 手踭要向外撐（企直放手喺身邊時，手踭貼近身體）
    scores.hips = (f.wrHipL < 0.5 && f.wrHipR < 0.5 && f.wrUpL < 0.1 && f.wrUpR < 0.1 && f.elOutL > 0.85 && f.elOutR > 0.85) ? 1 : 0;
    // 單腳企：一隻腳眼明顯高過另一隻，而且唔係蹲低
    scores.one_leg = (legsSeen && f.ankleDiff > 0.28 && f.hipStandAnkle > 0.5) ? 1 + f.ankleDiff : 0;
    // 蹲低：膝頭彎曲，髖關節降低
    const bent = Math.min(f.kneeAngleL, f.kneeAngleR) < 135;
    scores.squat = (legsSeen && bent && f.hipStandAnkle < 0.88 && f.ankleDiff < 0.28) ? 1 + (0.88 - f.hipStandAnkle) : 0;

    // 腿部動作優先：例如單腳企時雙手舉高，都當係單腳企
    let best = null;
    if (scores.squat) best = 'squat';
    else if (scores.one_leg) best = 'one_leg';
    else {
      let bs = 0;
      for (const k of ['arms_up', 't_pose', 'hips']) if (scores[k] > bs) { bs = scores[k]; best = k; }
    }
    const matches = Object.keys(scores).filter((k) => scores[k] > 0);
    return { pose: best, matches, visible: true, legsSeen, scores, f };
  }

  // 畫示範公仔：points 用 0..1 座標
  const FIGURES = {
    arms_up: { head: [0.5, 0.17], neck: [0.5, 0.25], hip: [0.5, 0.56],
      lEl: [0.40, 0.15], lWr: [0.36, 0.04], rEl: [0.60, 0.15], rWr: [0.64, 0.04],
      lKn: [0.45, 0.76], lAn: [0.44, 0.95], rKn: [0.55, 0.76], rAn: [0.56, 0.95] },
    t_pose: { head: [0.5, 0.17], neck: [0.5, 0.25], hip: [0.5, 0.56],
      lEl: [0.32, 0.25], lWr: [0.16, 0.25], rEl: [0.68, 0.25], rWr: [0.84, 0.25],
      lKn: [0.45, 0.76], lAn: [0.44, 0.95], rKn: [0.55, 0.76], rAn: [0.56, 0.95] },
    one_leg: { head: [0.5, 0.17], neck: [0.5, 0.25], hip: [0.5, 0.56],
      lEl: [0.32, 0.25], lWr: [0.16, 0.25], rEl: [0.68, 0.25], rWr: [0.84, 0.25],
      lKn: [0.46, 0.76], lAn: [0.46, 0.95], rKn: [0.64, 0.66], rAn: [0.54, 0.74] },
    hips: { head: [0.5, 0.17], neck: [0.5, 0.25], hip: [0.5, 0.56],
      lEl: [0.30, 0.40], lWr: [0.43, 0.53], rEl: [0.70, 0.40], rWr: [0.57, 0.53],
      lKn: [0.45, 0.76], lAn: [0.44, 0.95], rKn: [0.55, 0.76], rAn: [0.56, 0.95] },
    squat: { head: [0.5, 0.34], neck: [0.5, 0.42], hip: [0.5, 0.68],
      lEl: [0.38, 0.50], lWr: [0.42, 0.60], rEl: [0.62, 0.50], rWr: [0.58, 0.60],
      lKn: [0.32, 0.70], lAn: [0.40, 0.95], rKn: [0.68, 0.70], rAn: [0.60, 0.95] },
  };

  function drawFigure(ctx, id, w, h, color = '#ff7a1a') {
    const F = FIGURES[id]; if (!F) return;
    const X = (p) => p[0] * w, Y = (p) => p[1] * h;
    const lSh = [F.neck[0] - 0.09, F.neck[1] + 0.01], rSh = [F.neck[0] + 0.09, F.neck[1] + 0.01];
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(6, w * 0.045);
    const line = (a, b) => { ctx.beginPath(); ctx.moveTo(X(a), Y(a)); ctx.lineTo(X(b), Y(b)); ctx.stroke(); };
    line(F.neck, F.hip);
    line(lSh, rSh);
    line(lSh, F.lEl); line(F.lEl, F.lWr);
    line(rSh, F.rEl); line(F.rEl, F.rWr);
    const lHip = [F.hip[0] - 0.05, F.hip[1]], rHip = [F.hip[0] + 0.05, F.hip[1]];
    line(lHip, F.lKn); line(F.lKn, F.lAn);
    line(rHip, F.rKn); line(F.rKn, F.rAn);
    // 手掌
    ctx.fillStyle = '#ffd166';
    for (const p of [F.lWr, F.rWr]) { ctx.beginPath(); ctx.arc(X(p), Y(p), w * 0.035, 0, Math.PI * 2); ctx.fill(); }
    // 頭
    ctx.beginPath(); ctx.arc(X(F.head), Y(F.head), w * 0.085, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe0bd'; ctx.fill(); ctx.lineWidth = Math.max(4, w * 0.025); ctx.strokeStyle = color; ctx.stroke();
    // 眼同笑
    ctx.fillStyle = '#333';
    const hr = w * 0.085;
    ctx.beginPath(); ctx.arc(X(F.head) - hr * 0.35, Y(F.head) - hr * 0.1, hr * 0.1, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(X(F.head) + hr * 0.35, Y(F.head) - hr * 0.1, hr * 0.1, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(X(F.head), Y(F.head) + hr * 0.15, hr * 0.45, 0.15 * Math.PI, 0.85 * Math.PI); ctx.lineWidth = Math.max(2, w * 0.012); ctx.strokeStyle = '#333'; ctx.stroke();
    ctx.restore();
  }

  const POSE_CONNECTIONS = [[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28],[27,31],[28,32],[0,11],[0,12]];

  root.PoseCheck = { POSES, classify, features, drawFigure, POSE_CONNECTIONS };
})(typeof window !== 'undefined' ? window : globalThis);
