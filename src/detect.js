// Détection des mouvements (MediaPipe Pose), règles de validation des trois exercices,
// dessin du squelette et démos synthétiques.
const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/pose@0.5.1675469404/';
const BODY_MIN = 155; // alignement mini pendant une pompe
const PLANK_MIN = 160; // alignement mini pendant le gainage
const UP = 150, START_DOWN = 140;
const SIDES = { L: [11, 13, 15, 23, 25, 27], R: [12, 14, 16, 24, 26, 28] };
const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]];
const mmss = (s) => { s = Math.round(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

function ang(a, b, c) {
  const v1 = [a[0] - b[0], a[1] - b[1]], v2 = [c[0] - b[0], c[1] - b[1]];
  const d = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2) || 1);
  return (Math.acos(Math.max(-1, Math.min(1, d))) * 180) / Math.PI;
}
function pick(lm) {
  const sc = (k) => SIDES[k].reduce((a, i) => a + (lm[i]?.visibility ?? 0), 0);
  return sc('L') >= sc('R') ? 'L' : 'R';
}

export function createDetector({ canvas, video, stage, thr, ui }) {
  const cx = canvas.getContext('2d');
  let S, run = 0, running = false, pose = null, ready = null, clock = () => 0, isDemo = false;
  const det = { ex: 'P', target: null };

  det.reset = () => {
    S = { ok: 0, ko: 0, phase: 'wait', min: 180, minB: 180, ema: null, emaB: null, emaK: null, n: 0, sec: 0, last: null, fault: null, fs: 0, best: 0, run: 0, hit: false };
    ui.count(0, 0, det.ex);
  };
  det.reset();
  det.cue = ui.cue;
  det.result = () => (det.ex === 'G' ? Math.round(S.sec) : S.ok);
  det.clear = () => { cx.fillStyle = '#0a0c16'; cx.fillRect(0, 0, canvas.width, canvas.height); };

  const checkTarget = () => {
    if (det.target == null || S.hit) return;
    if (det.result() >= det.target) { S.hit = true; ui.cue('Défi égalé ! Continuez pour le battre', 'good'); }
  };
  const counted = (ok, lab, why, depth, word) => {
    ok ? S.ok++ : S.ko++;
    ui.count(S.ok, S.ko, det.ex);
    ui.event?.('rep', { ok, n: S.ok, why });
    ui.log('#' + S.n, Math.round(depth) + '°', ok, ok ? lab[0] : lab[1], why);
    ui.cue(ok ? `${word} ${S.n} ${lab[0].toLowerCase()}` : `${word} ${S.n} ${lab[1].toLowerCase()}`, ok ? 'good' : 'bad');
    if (ok) setTimeout(checkTarget, 700);
  };

  /* ----- règles ----- */
  function pushup(E, B) {
    const T = thr();
    if (S.phase === 'wait') { if (E > UP) { S.phase = 'up'; ui.cue('En position, c\'est parti !', 'good'); } else ui.cue('Tendez les bras pour commencer'); }
    else if (S.phase === 'up') { if (E < START_DOWN) { S.phase = 'down'; S.min = E; S.minB = B; } else ui.cue(S.n ? 'Encore une !' : 'Descendez…'); }
    else {
      S.min = Math.min(S.min, E); S.minB = Math.min(S.minB, B);
      if (B < BODY_MIN) ui.cue('Gainez ! Hanches alignées', 'bad'); else if (E <= T) ui.cue('Bien bas ✓ remontez', 'good'); else ui.cue('Plus bas…');
      if (E > UP) {
        S.phase = 'up'; S.n++;
        let ok = true, why = 'amplitude et gainage OK';
        if (S.min > T) { ok = false; why = `pas assez bas (${Math.round(S.min)}° > ${T}°)`; }
        else if (S.minB < BODY_MIN) { ok = false; why = `gainage : corps à ${Math.round(S.minB)}°`; }
        counted(ok, ['Validée', 'Refusée'], why, S.min, 'Pompe');
      }
    }
  }
  function squat(pk, ph, pa, ps) {
    const T = thr(), k = ang(ph, pk, pa);
    const lean = (Math.atan2(Math.abs(ps[0] - ph[0]), ph[1] - ps[1]) * 180) / Math.PI;
    S.emaK = S.emaK == null ? k : S.emaK * 0.5 + k * 0.5;
    const K = S.emaK;
    const upright = (Math.abs(Math.atan2(pa[1] - ps[1], Math.abs(pa[0] - ps[0]))) * 180) / Math.PI > 50;
    if (!upright && S.phase !== 'down') { ui.cue('Mettez-vous debout, de profil'); return K; }
    if (S.phase === 'wait') { if (K > 160) { S.phase = 'up'; ui.cue('En position, c\'est parti !', 'good'); } else ui.cue('Tenez-vous droit pour commencer'); }
    else if (S.phase === 'up') { if (K < 145) { S.phase = 'down'; S.min = K; S.minB = lean; } else ui.cue(S.n ? 'Encore un !' : 'Descendez…'); }
    else {
      S.min = Math.min(S.min, K); S.minB = Math.max(S.minB, lean);
      if (lean > 60) ui.cue('Redressez le buste !', 'bad'); else if (K <= T) ui.cue('Bien bas ✓ remontez', 'good'); else ui.cue('Plus bas…');
      if (K > 160) {
        S.phase = 'up'; S.n++;
        let ok = true, why = 'profondeur et buste OK';
        if (S.min > T) { ok = false; why = `pas assez bas (${Math.round(S.min)}° > ${T}°)`; }
        else if (S.minB > 60) { ok = false; why = `buste trop penché (${Math.round(S.minB)}°)`; }
        counted(ok, ['Validé', 'Refusé'], why, S.min, 'Squat');
      }
    }
    return K;
  }
  function endFault(t) {
    if (!S.fault) return;
    const d = t - S.fs;
    if (d >= 0.8) { S.ko++; ui.count(S.sec, S.ko, 'G'); ui.log(mmss(S.fs), Math.round(d) + ' s', false, 'Cassure', S.fault); }
    S.fault = null;
  }
  function plank(B, below, dt, t) {
    if (B >= PLANK_MIN) {
      endFault(t); S.sec += dt; S.run += dt; S.best = Math.max(S.best, S.run);
      ui.count(S.sec, S.ko, 'G');
      ui.event?.('tick', S.sec);
      if (det.target != null && S.sec >= det.target) ui.cue('Défi égalé ! Tenez encore', 'good');
      else ui.cue(S.sec < 3 ? 'Position validée, tenez !' : 'Tenez… ' + mmss(S.sec), 'good');
    } else {
      const f = below ? 'hanches trop basses' : 'fesses trop hautes';
      if (S.fault !== f) { endFault(t); S.fault = f; S.fs = t; ui.event?.('fault', f); }
      S.run = 0;
      ui.cue(below ? 'Remontez les hanches !' : 'Descendez les fesses !', 'bad');
    }
  }
  function analyse(lm, w, h, t) {
    const side = pick(lm), [s, e, wr, hp, kn, an] = SIDES[side].map((i) => lm[i]);
    const dt = S.last == null ? 0 : Math.min(0.5, Math.max(0, t - S.last)); S.last = t;
    if (Math.min(s.visibility, e.visibility, hp.visibility, an.visibility) < 0.45) { ui.cue('Corps pas entièrement visible : reculez le téléphone', 'bad'); return { side }; }
    const P = (p) => [p.x * w, p.y * h], ps = P(s), ph = P(hp), pa = P(an);
    if (det.ex === 'S') return { side, el: squat(P(kn), ph, pa, ps) };
    const el = ang(ps, P(e), P(wr)), bd = ang(ps, ph, pa);
    const tilt = (Math.abs(Math.atan2(pa[1] - ps[1], Math.abs(pa[0] - ps[0]))) * 180) / Math.PI;
    const below = ((pa[0] - ps[0]) * (ph[1] - ps[1]) - (pa[1] - ps[1]) * (ph[0] - ps[0])) * Math.sign(pa[0] - ps[0] || 1) > 0;
    S.ema = S.ema == null ? el : S.ema * 0.5 + el * 0.5;
    S.emaB = S.emaB == null ? bd : S.emaB * 0.6 + bd * 0.4;
    if (tilt > 45) { ui.cue(det.ex === 'P' ? 'Mettez-vous en position de pompe' : 'Mettez-vous en planche'); if (det.ex === 'G') endFault(t); return { side, el: S.ema }; }
    if (det.ex === 'P') pushup(S.ema, S.emaB); else plank(S.emaB, below, dt, t);
    return { side, el: S.ema };
  }

  /* ----- dessin ----- */
  function draw(lm, w, h, src, info) {
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; stage.style.aspectRatio = w + '/' + h; }
    if (src) cx.drawImage(src, 0, 0, w, h);
    else {
      const g = cx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#1a2150'); g.addColorStop(1, '#0a0c16');
      cx.fillStyle = g; cx.fillRect(0, 0, w, h);
      cx.fillStyle = '#2a3166'; cx.fillRect(0, h * 0.88, w, h * 0.12);
    }
    if (!lm) return;
    const sd = info && info.side ? SIDES[info.side] : null;
    const hot = sd ? (det.ex === 'P' ? sd.slice(0, 3) : det.ex === 'S' ? [sd[3], sd[4], sd[5]] : [sd[0], sd[3], sd[4], sd[5]]) : [];
    const lw = Math.max(3, w / 220);
    cx.lineCap = 'round';
    for (const [a, b] of BONES) {
      const A = lm[a], B = lm[b];
      if (!A || !B || A.visibility < 0.3 || B.visibility < 0.3) continue;
      const on = hot.includes(a) && hot.includes(b);
      cx.strokeStyle = on ? '#ffcf33' : 'rgba(255,255,255,.85)'; cx.lineWidth = on ? lw * 1.8 : lw;
      cx.beginPath(); cx.moveTo(A.x * w, A.y * h); cx.lineTo(B.x * w, B.y * h); cx.stroke();
    }
    for (const i of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
      const p = lm[i];
      if (!p || p.visibility < 0.3) continue;
      cx.fillStyle = hot.includes(i) ? '#ffcf33' : '#fff';
      cx.beginPath(); cx.arc(p.x * w, p.y * h, lw * 1.4, 0, 7); cx.fill();
    }
    if (lm[0] && lm[0].visibility > 0.3) { cx.strokeStyle = 'rgba(255,255,255,.85)'; cx.lineWidth = lw; cx.beginPath(); cx.arc(lm[0].x * w, lm[0].y * h, w / 45, 0, 7); cx.stroke(); }
    cx.font = `800 ${Math.round(w / 26)}px "Barlow Condensed",sans-serif`;
    cx.fillStyle = '#ffcf33';
    if (det.ex !== 'G' && info && info.el != null) { const e = lm[hot[1]]; cx.fillText(Math.round(info.el) + '°', e.x * w + w / 60, e.y * h - w / 60); }
    if (det.ex === 'G' && sd && S.emaB != null) { const p = lm[sd[3]]; cx.fillStyle = S.emaB >= PLANK_MIN ? '#ffcf33' : '#ff4d3d'; cx.fillText(Math.round(S.emaB) + '°', p.x * w - w / 40, p.y * h - w / 30); }
  }

  /* ----- modèle ----- */
  function loadPose() {
    if (ready) return ready;
    if (typeof window.Pose === 'undefined') return Promise.reject(new Error('bibliothèque de détection non chargée'));
    ui.status('Chargement du modèle de détection (≈ 15 Mo, une seule fois)…');
    pose = new window.Pose({ locateFile: (f) => CDN + f });
    pose.setOptions({ modelComplexity: 0, smoothLandmarks: true, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
    pose.onResults((r) => {
      const w = video.videoWidth || 1280, h = video.videoHeight || 720, lm = r.poseLandmarks;
      const info = lm ? analyse(lm, w, h, clock()) : null;
      if (!lm) ui.cue('Personne détectée ? Cadrez le corps entier', 'bad');
      draw(lm, w, h, r.image, info);
    });
    ready = Promise.race([pose.initialize(), new Promise((_, j) => setTimeout(() => j(new Error('délai dépassé')), 30000))])
      .then(() => ui.status(''))
      .catch((e) => { ready = null; throw e; });
    return ready;
  }
  const fail = (e) => { ui.status('Le modèle de détection n\'a pas pu se charger (' + e.message + '). Vérifiez la connexion, puis réessayez.'); ui.cue(''); };

  function start(demo) { det.reset(); isDemo = demo; run++; running = true; ui.started(); return run; }
  det.stop = (finished) => {
    if (!running) return;
    running = false;
    run++;
    video.pause();
    if (video.srcObject) { video.srcObject.getTracks().forEach((t) => t.stop()); video.srcObject = null; }
    ui.stopped();
    if (det.ex === 'G' && S.last != null) endFault(S.last);
    if (S.n || S.sec || finished) ui.finished({ value: det.result(), n: S.n, ko: S.ko, best: S.best, demo: isDemo });
  };

  det.playFile = async (file) => {
    if (!file) return;
    const id = start(false);
    ui.cue('Analyse de la vidéo…');
    try { await loadPose(); } catch (e) { fail(e); return; }
    video.srcObject = null; video.src = URL.createObjectURL(file); video.playbackRate = 0.75;
    clock = () => video.currentTime;
    try { await video.play(); } catch (e) { ui.status('Lecture impossible : ' + e.message); return; }
    const loop = async () => {
      if (id !== run) return;
      if (video.ended) { det.stop(true); ui.cue('Analyse terminée'); return; }
      if (video.readyState >= 2) await pose.send({ image: video });
      requestAnimationFrame(loop);
    };
    loop();
  };

  det.live = async () => {
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 1280, height: 720 }, audio: false }); }
    catch { ui.status('Accès à la caméra refusé : autorisez-la dans le navigateur, ou utilisez « Compter ma série ».'); return; }
    const id = start(false);
    try { await loadPose(); } catch (e) { fail(e); stream.getTracks().forEach((t) => t.stop()); return; }
    video.src = ''; video.srcObject = stream; clock = () => performance.now() / 1000;
    await video.play();
    const loop = async () => { if (id !== run) return; await pose.send({ image: video }); requestAnimationFrame(loop); };
    loop();
  };

  /* ----- démos synthétiques ----- */
  const W = 1280, H = 720, Lp = 95;
  const blank = () => Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
  function body(sx, sy, ex, ey, wx, wy, off) {
    const ax = 0.86, ay = 0.87, l = (f, d) => ({ x: sx + (ax - sx) * f, y: sy + (ay - sy) * f + d, visibility: 1 });
    const lm = blank();
    lm[0] = { x: sx - 0.05, y: sy - 0.03, visibility: 1 }; lm[11] = { x: sx, y: sy, visibility: 1 };
    lm[13] = { x: ex, y: ey, visibility: 1 }; lm[15] = { x: wx, y: wy, visibility: 1 };
    lm[23] = l(0.47, off); lm[25] = l(0.74, off * 0.5); lm[27] = { x: ax, y: ay, visibility: 1 };
    return lm;
  }
  const DEMO = {
    P(t) {
      const dur = 1.7, reps = [78, 82, 80, 115, 84, 79, 83, 81], k = Math.floor(t / dur);
      if (k > reps.length) return null;
      const p = (t % dur) / dur;
      const th = k >= 1 ? 170 - (170 - reps[k - 1]) * Math.sin(Math.PI * p) ** 1.4 : 170;
      const r = (th * Math.PI) / 360, hp = 2 * Lp * Math.sin(r), wyp = 0.86 * H;
      return body(0.3, (wyp - hp) / H, (0.3 * W + Lp * Math.cos(r)) / W, (wyp - hp / 2) / H, 0.3, 0.86, k === 6 ? Math.sin(Math.PI * p) * 0.2 : 0);
    },
    G(t) {
      if (t > 24) return null;
      const ey = 0.86, sy = ey - Lp / H;
      const off = t > 9 && t < 12 ? 0.13 * Math.sin((Math.PI * (t - 9)) / 3) : t > 17 && t < 19.5 ? -0.13 * Math.sin((Math.PI * (t - 17)) / 2.5) : 0;
      return body(0.3, sy, 0.3, ey, 0.3 - Lp / W, ey, off);
    },
    S(t) {
      const dur = 1.9, reps = [80, 84, 78, 122, 82, 79, 85, 80], k = Math.floor(t / dur);
      if (k > reps.length) return null;
      const p = (t % dur) / dur;
      const th = k >= 1 ? 175 - (175 - reps[k - 1]) * Math.sin(Math.PI * p) ** 1.4 : 175;
      const L = 150, Tr = 170, ax = 0.55 * W, ay = 0.88 * H, a = (((180 - th) / 2) * Math.PI) / 180;
      const kx = ax - L * Math.sin(a), ky = ay - L * Math.cos(a), hx = kx + L * Math.sin(a), hy = ky - L * Math.cos(a);
      const lean = ((18 + (175 - th) * 0.25 + (k === 6 ? 32 * Math.sin(Math.PI * p) : 0)) * Math.PI) / 180;
      const sx = hx - Tr * Math.sin(lean), sy = hy - Tr * Math.cos(lean);
      const n = (x, y) => ({ x: x / W, y: y / H, visibility: 1 }), lm = blank();
      lm[0] = n(sx - 12, sy - 40); lm[11] = n(sx, sy); lm[13] = n(sx - 90, sy + 10); lm[15] = n(sx - 175, sy + 5);
      lm[23] = n(hx, hy); lm[25] = n(kx, ky); lm[27] = n(ax, ay);
      return lm;
    },
  };
  const DEMO_TXT = {
    P: 'Démo : squelette simulé, 8 pompes dont une trop haute et une hanches affaissées.',
    S: 'Démo : squelette simulé, 8 squats dont un trop haut et un buste trop penché.',
    G: 'Démo : planche simulée de 24 s, avec une chute des hanches puis des fesses trop hautes.',
  };
  det.demo = () => {
    const id = start(true), gen = DEMO[det.ex], t0 = performance.now();
    ui.status(DEMO_TXT[det.ex]);
    const f = (now) => {
      if (id !== run) return;
      const t = (now - t0) / 1000, lm = gen(t);
      if (!lm) { det.stop(true); ui.cue('Démo terminée'); return; }
      draw(lm, W, H, null, analyse(lm, W, H, t));
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  };

  return det;
}
