// Coach vocal : annonce les répétitions et la durée, la distance au record du jour
// et au défi en cours, et pousse à aller un peu plus loin.
// Voix : Inworld TTS via la fonction Supabase « tts » ; repli sur la voix du navigateur.

const CACHE_NAME = 'voix-coach-v1';

/* ================= moteur audio ================= */
export function createVoice({ url, key }) {
  let enabled = true;
  try { enabled = localStorage.getItem('defisVoix') !== '0'; } catch { /* */ }
  let ctx = null, current = null, playing = false, queue = [], fails = 0;
  const mem = new Map(), pending = new Map(), toFetch = [];
  let fetching = 0;
  const ttsOn = () => Boolean(url) && fails < 3;

  function unlock() {
    try {
      ctx ??= new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume();
    } catch { /* pas de Web Audio */ }
    // iOS : une première phrase vide « débloque » aussi la synthèse du navigateur
    try { if (window.speechSynthesis && !ttsOn()) speechSynthesis.speak(new SpeechSynthesisUtterance('')); } catch { /* */ }
  }

  async function bytesFor(text) {
    const cacheKey = new Request('https://voix.local/' + encodeURIComponent(text));
    try {
      const c = await caches.open(CACHE_NAME);
      const hit = await c.match(cacheKey);
      if (hit) return hit.arrayBuffer();
    } catch { /* Cache Storage indisponible */ }
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, apikey: key },
      body: JSON.stringify({ text }),
    });
    if (!r.ok) throw new Error('TTS ' + r.status);
    const buf = await r.arrayBuffer();
    try { (await caches.open(CACHE_NAME)).put(cacheKey, new Response(buf.slice(0), { headers: { 'Content-Type': 'audio/mpeg' } })); } catch { /* */ }
    return buf;
  }
  function clip(text) {
    if (mem.has(text)) return Promise.resolve(mem.get(text));
    if (pending.has(text)) return pending.get(text);
    const p = bytesFor(text)
      .then((b) => ctx.decodeAudioData(b))
      .then((audio) => { mem.set(text, audio); fails = 0; return audio; })
      .catch((e) => { fails++; throw e; })
      .finally(() => pending.delete(text));
    pending.set(text, p);
    return p;
  }

  // Préchargement en arrière-plan, deux requêtes à la fois
  function prefetch(texts) {
    if (!enabled || !ttsOn() || !ctx) return;
    for (const t of [].concat(texts)) if (t && !mem.has(t) && !pending.has(t) && !toFetch.includes(t)) toFetch.push(t);
    pumpFetch();
  }
  function pumpFetch() {
    while (fetching < 2 && toFetch.length && ttsOn()) {
      const t = toFetch.shift();
      fetching++;
      clip(t).catch(() => {}).finally(() => { fetching--; pumpFetch(); });
    }
  }

  function browserSay(text) {
    return new Promise((res) => {
      if (!window.speechSynthesis) return res();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'fr-FR';
      u.rate = 1.08;
      u.onend = u.onerror = () => res();
      speechSynthesis.speak(u);
      setTimeout(res, 7000);
    });
  }
  async function play(text) {
    if (window.__coachLog) window.__coachLog.push(text); // pour les tests
    if (ttsOn() && ctx) {
      try {
        const audio = await Promise.race([clip(text), new Promise((_, j) => setTimeout(() => j(new Error('lent')), 2500))]);
        await new Promise((res) => {
          const s = ctx.createBufferSource();
          s.buffer = audio;
          s.connect(ctx.destination);
          s.onended = res;
          current = s;
          s.start();
        });
        current = null;
        return;
      } catch { /* repli ci-dessous */ }
    }
    await browserSay(text);
  }
  async function pump() {
    if (playing) return;
    playing = true;
    while (queue.length) {
      const it = queue.shift();
      if (performance.now() - it.t > it.ttl) continue; // trop vieux : on saute
      await play(it.text);
    }
    playing = false;
  }

  // kind « count » : un nouveau comptage remplace celui qui attend encore
  function say(text, { kind = 'info', ttl = 5000 } = {}) {
    if (!enabled || !text) return;
    if (kind === 'count') queue = queue.filter((q) => q.kind !== 'count');
    if (kind === 'urgent') queue = [];
    queue.push({ text, kind, ttl, t: performance.now() });
    pump();
  }
  function stop() {
    queue = [];
    toFetch.length = 0;
    try { current?.stop(); } catch { /* */ }
    try { window.speechSynthesis?.cancel(); } catch { /* */ }
  }
  function setEnabled(v) {
    enabled = v;
    try { localStorage.setItem('defisVoix', v ? '1' : '0'); } catch { /* */ }
    if (!v) stop();
  }
  return { unlock, say, prefetch, stop, setEnabled, get enabled() { return enabled; }, get busy() { return playing; } };
}

/* ================= commentaires ================= */
const UNIT = { P: ['pompe', 'pompes'], S: ['squat', 'squats'] };
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const plural = (ex, n) => UNIT[ex][n > 1 ? 1 : 0];
const one = (ex) => (ex === 'P' ? 'une' : 'un');

export function dur(s) {
  s = Math.round(s);
  if (s < 60) return `${s} seconde${s > 1 ? 's' : ''}`;
  const m = Math.floor(s / 60), r = s % 60;
  return `${m} minute${m > 1 ? 's' : ''}${r ? ' ' + r : ''}`;
}

export function createCoach(voice) {
  let st = null, timer = null;

  // ---- phrases réutilisables (aussi préchargées) ----
  const countTxt = (n) => String(n);
  function leftTxt(ex, left, goal) {
    // goal : « avant le record du jour » ou « pour relever le défi de Léa »
    if (ex === 'G') return `Plus que ${dur(left)} ${goal} !`;
    return left === 1 ? `Plus qu'${one(ex)} ${UNIT[ex][0]} ${goal} !` : `Plus que ${left} ${plural(ex, left)} ${goal} !`;
  }
  const MORE = {
    P: ['Allez, encore une !', 'Une de plus !', 'Encore une, vous pouvez !', 'Ne lâchez rien, une de plus !'],
    S: ['Allez, encore un !', 'Un de plus !', 'Encore un, vous pouvez !', 'Ne lâchez rien, un de plus !'],
    G: ['Tenez bon !', 'Respirez, et tenez encore !', 'Encore quelques secondes !', 'Chaque seconde compte !'],
  };

  function goals() {
    const g = [];
    if (st.defi) g.push({ id: 'defi', v: st.defi.v, txt: `pour relever le défi de ${st.defi.by}` });
    if (st.record && (!st.defi || st.record.v !== st.defi.v)) g.push({ id: 'rec', v: st.record.v, txt: 'avant le record du jour' });
    return g;
  }

  function begin({ ex, record, defi, me }) {
    end(true);
    st = { ex, record, defi, me, n: 0, sec: 0, lastRep: performance.now(), lastInfo: -99, nextTick: 10, beat: new Set(), stallSaid: false, fault: null, moreIdx: 0, started: performance.now() };
    const label = { P: 'pompes', S: 'squats', G: 'gainage' }[ex];
    const val = (v) => (ex === 'G' ? dur(v) : `${v} ${plural(ex, v)}`);
    let intro;
    if (record) {
      const who = record.by === me ? 'par vous' : `par ${record.by}`;
      intro = `Record du jour : ${val(record.v)}, ${who}. À vous de jouer !`;
    } else {
      intro = ex === 'G' ? 'Personne n\'a encore fait de gainage aujourd\'hui. À vous de fixer le record !' : `Personne n'a encore fait de ${label} aujourd'hui. À vous de fixer le record !`;
    }
    if (defi) intro += ` Objectif : ${val(defi.v)} pour relever le défi de ${defi.by}.`;
    voice.say(intro, { ttl: 15000 });

    // Préchargement : les nombres ou les durées jusqu'un peu au-delà de l'objectif
    const top = Math.max(record?.v || 0, defi?.v || 0);
    const list = [...MORE[ex]];
    if (ex === 'G') for (let s = 10; s <= Math.max(120, top + 60); s += 10) list.push(dur(s));
    else for (let i = 1; i <= Math.min(Math.max(20, top + 5), 80); i++) list.push(countTxt(i));
    voice.prefetch(list);

    timer = setInterval(watch, 1000);
  }

  // Relance quand on marque une pause (pompes, squats)
  function watch() {
    if (!st || st.ex === 'G' || !st.n) return;
    const idle = performance.now() - st.lastRep;
    if (idle > 5500 && !st.stallSaid) {
      st.stallSaid = true;
      voice.say(MORE[st.ex][st.moreIdx++ % MORE[st.ex].length], { ttl: 3000 });
    }
  }

  function milestones(value) {
    const ex = st.ex;
    for (const g of goals()) {
      const left = g.v - value;
      const key = g.id + ':' + left;
      if (st.beat.has(key)) continue;
      const steps = ex === 'G' ? [30, 10, 5] : [10, 5, 3, 2, 1];
      if (left > 0 && steps && steps.includes(left)) { st.beat.add(key); return leftTxt(ex, left, g.txt); }
      if (left === 0 && !st.beat.has(g.id + ':eq')) {
        st.beat.add(g.id + ':eq');
        if (g.id === 'defi') return ex === 'G' ? `Défi de ${st.defi.by} égalé ! Tenez encore pour le battre !` : `Défi de ${st.defi.by} égalé ! ${MORE[ex][0]}`;
        return ex === 'G' ? 'Record du jour égalé ! Tenez encore !' : `Record du jour égalé ! ${ex === 'P' ? 'Encore une' : 'Encore un'} pour le battre !`;
      }
      if (left < 0 && !st.beat.has(g.id + ':win')) {
        st.beat.add(g.id + ':win');
        if (g.id === 'defi') return `Défi de ${st.defi.by} battu ! ${ex === 'G' ? 'Chaque seconde de plus compte.' : 'Allez, toujours plus loin !'}`;
        return `Nouveau record du jour ! ${ex === 'G' ? 'Tenez, chaque seconde compte.' : 'Allez, ' + (ex === 'P' ? 'une' : 'un') + ' de plus !'}`;
      }
    }
    return null;
  }

  // Pompes et squats : répétition validée ou refusée
  function rep({ ok, n, why }) {
    if (!st) return;
    st.lastRep = performance.now();
    st.stallSaid = false;
    if (!ok) {
      const fix = /buste/.test(why) ? 'Redressez le buste !' : /gainage/.test(why) ? 'Gainez, hanches alignées !' : 'Plus bas !';
      voice.say(fix, { kind: 'count', ttl: 2000 });
      return;
    }
    st.n = n;
    voice.say(countTxt(n), { kind: 'count', ttl: 1800 });
    const m = milestones(n);
    if (m) voice.say(m, { ttl: 6000 });
    else if (n > 0 && st.beat.size && [...st.beat].some((k) => k.endsWith(':win')) && n % 3 === 0) {
      voice.say(MORE[st.ex][st.moreIdx++ % MORE[st.ex].length], { ttl: 3000 });
    }
    // Préchargement des phrases probables de la répétition suivante
    const next = [countTxt(n + 1)];
    for (const g of goals()) { const l = g.v - (n + 1); if ([10, 5, 3, 2, 1].includes(l)) next.push(leftTxt(st.ex, l, g.txt)); }
    voice.prefetch(next);
  }

  // Gainage : appelé à chaque image tant que la position est bonne
  function tick(sec) {
    if (!st || st.ex !== 'G') return;
    st.sec = sec;
    if (st.fault) st.fault = null;
    // Durée toutes les 10 s
    if (sec >= st.nextTick) {
      st.nextTick = Math.floor(sec / 10) * 10 + 10;
      const m = milestones(Math.floor(sec));
      voice.say(m || dur(Math.floor(sec / 10) * 10), { kind: m ? 'info' : 'count', ttl: m ? 5000 : 2500 });
      if (m) st.lastInfo = sec;
      voice.prefetch(dur(st.nextTick));
      return;
    }
    const m = milestones(Math.floor(sec));
    if (m) { voice.say(m, { ttl: 5000 }); st.lastInfo = sec; return; }
    // De temps en temps (≈ toutes les 25 s, entre deux annonces de durée) : le temps exact qui reste
    const phase = sec % 10;
    if (sec - st.lastInfo >= 25 && phase > 4 && phase < 6) {
      st.lastInfo = sec;
      const g = goals().find((g) => g.v - sec > 3);
      if (g && g.v - sec <= 180) voice.say(leftTxt('G', Math.round(g.v - sec), g.txt), { ttl: 4000 });
      else if ([...st.beat].some((k) => k.endsWith(':win'))) voice.say(MORE.G[st.moreIdx++ % MORE.G.length], { ttl: 3000 });
    }
  }
  function fault(f) {
    if (!st || st.fault === f) return;
    st.fault = f;
    voice.say(/basses/.test(f) ? 'Remontez les hanches !' : 'Descendez les fesses !', { kind: 'urgent', ttl: 2000 });
  }

  function end(silent, r) {
    clearInterval(timer);
    timer = null;
    if (!st) return;
    const s = st;
    st = null;
    if (silent || !r) return;
    const ex = s.ex, v = r.value;
    if (!v) return;
    const val = ex === 'G' ? dur(v) : `${v} ${plural(ex, v)} ${ex === 'P' ? 'validées' : 'validés'}`;
    let txt = `Bravo ! ${val.charAt(0).toUpperCase() + val.slice(1)}.`;
    if (!s.record || v > s.record.v) txt += ' C\'est le nouveau record du jour !';
    else if (v === s.record.v) txt += ' Vous égalez le record du jour.';
    else txt += ` Le record du jour reste à ${ex === 'G' ? dur(s.record.v) : s.record.v}. La prochaine fois !`;
    voice.say(txt, { ttl: 15000 });
  }

  return { begin, rep, tick, fault, end };
}
