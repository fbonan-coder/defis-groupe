import * as db from './store.js';
import { createDetector } from './detect.js';
import { createVoice, createCoach } from './coach.js';

const $ = (id) => document.getElementById(id);
const COLS = ['#ffcf33', '#7ee0ff', '#ff9ad5', '#9dffb0', '#ffa45c', '#c6a8ff', '#ffffff'];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mmss = (s) => { s = Math.round(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const UN = { P: 'pompe', S: 'squat' };
const CNT = (x) => x !== 'G';
const fmt = (ex, v) => (CNT(ex) ? `${v} ${UN[ex]}${v > 1 ? 's' : ''}` : `${mmss(v)} de gainage`);
const big = (ex, v) => (CNT(ex) ? `${v} <small>${UN[ex]}s</small>` : `${mmss(v)} <small>de gainage</small>`);
const short = (ex, v) => (CNT(ex) ? v : mmss(v));
const APP = location.origin + location.pathname;
const wa = (t, link = APP) => 'https://wa.me/?text=' + encodeURIComponent(t + '\n' + link);

/* ---------- état ---------- */
let ME = null;
try { ME = localStorage.getItem('defisMoi'); } catch { /* */ }
let DATA = { membres: [], defis: [], seances: [] };
let ACT = null; // défi en cours de relève
let EX = 'P';
const status = (t) => { $('status').textContent = t; };
const nameOf = (n) => (n === ME ? 'Vous' : n);
const defiDe = (c) => (c.par === ME ? 'Mon défi' : 'Défi de ' + c.par);

/* ---------- données ---------- */
async function refresh() {
  try {
    DATA = await db.load();
  } catch (e) {
    status('Connexion au groupe impossible : ' + (e.message || e));
  }
  if (ME && !DATA.membres.includes(ME)) DATA.membres.push(ME);
  drawGroup();
}

function drawGroup() {
  const C = DATA.defis;
  const wins = (n) => C.filter((c) => c.res[n] != null && c.res[n] >= c.valeur).length;
  const launched = (n) => C.filter((c) => c.par === n).length;
  $('mem').innerHTML = DATA.membres.map((n, i) => `<span class="chip${n === ME ? ' me' : ''}" style="padding-right:12px"><b style="background:${COLS[i % 7]}"></b>${esc(nameOf(n))} <small>${wins(n)} relevé${wins(n) > 1 ? 's' : ''} · ${launched(n)} lancé${launched(n) > 1 ? 's' : ''}</small></span>`).join('')
    || '<span class="chip" style="padding-right:12px">Personne pour l\'instant</span>';
  $('bMe').textContent = ME ? `Vous êtes ${ME} · changer` : 'Choisir mon prénom';
  $('note').hidden = db.online;
  $('inv').href = wa('On se lance des défis sport entre nous : pompes, gainage et squats, validés par la caméra du téléphone. La vidéo reste sur votre téléphone, seuls les scores sont partagés. Rejoignez le groupe 💪');

  $('board').innerHTML = C.length ? C.map((c) => {
    const others = DATA.membres.filter((n) => n !== c.par);
    const mine = c.par === ME;
    const todo = !mine && (c.res[ME] == null || c.res[ME] < c.valeur);
    return `<div class="dc${ACT === c.id ? ' mine' : ''}">
  <div class="dh"><span>${mine ? '<strong>Vous</strong> défiez' : `<strong>${esc(c.par)}</strong> défie`} le groupe</span>${mine ? `<button data-x="${c.id}" aria-label="Retirer ce défi">×</button>` : ''}</div>
  <div class="dt num">${big(c.exercice, c.valeur)}</div>
  <ul class="dl">${others.map((n) => { const r = c.res[n]; return `<li><span>${esc(nameOf(n))}</span>${r == null ? '<b class="w">à faire</b>' : r >= c.valeur ? `<b class="y">✓ relevé · ${short(c.exercice, r)}</b>` : `<b class="x">raté · ${short(c.exercice, r)}</b>`}</li>`; }).join('') || '<li><span class="w">Invitez des amis pour qu\'ils le relèvent</span></li>'}</ul>
  ${todo ? `<button class="pri" data-go="${c.id}">${c.res[ME] != null ? 'Retenter ce défi' : 'Relever ce défi'}</button>` : mine ? '<span class="hint">Votre défi : attendez les autres.</span>' : '<span class="hint">Défi relevé ✓</span>'}
</div>`;
  }).join('') : '<p class="none">Aucun défi pour l\'instant. Faites une série, puis lancez le premier.</p>';

  const today = new Date().toDateString();
  const feed = DATA.seances.filter((s) => new Date(s.created_at).toDateString() === today);
  $('feed').innerHTML = feed.length ? feed.map((s) => `<li><span><strong>${esc(nameOf(s.membre))}</strong> · ${fmt(s.exercice, s.valeur)}${CNT(s.exercice) ? ' valides' : ''}${s.refus ? ` <span style="color:var(--mut)">(${s.refus} refus)</span>` : ''}</span><time>${new Date(s.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</time></li>`).join('')
    : '<li><span style="color:var(--mut)">Personne n\'a encore fait sa séance aujourd\'hui.</span></li>';
}

$('board').onclick = async (e) => {
  const x = e.target.closest('[data-x]');
  const go = e.target.closest('[data-go]');
  if (x) {
    if (ACT === x.dataset.x) setAct(null);
    try { await db.delDefi(x.dataset.x); } catch (err) { status('Suppression impossible : ' + err.message); }
    refresh();
  }
  if (go) openDefi(go.dataset.go);
};
function openDefi(id) {
  const c = DATA.defis.find((c) => c.id === id);
  if (!c) return;
  setEx(c.exercice, true);
  setAct(c.id);
  $('act').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function setAct(id) {
  ACT = id;
  const c = DATA.defis.find((c) => c.id === id);
  $('act').hidden = !c;
  if (c) $('actT').textContent = `${defiDe(c)} : égaler ${fmt(c.exercice, c.valeur)}`;
  det.target = c ? c.valeur : null;
  $('tgt').textContent = c ? `objectif ${short(c.exercice, c.valeur)}` : '';
  drawGroup();
}
$('actX').onclick = () => setAct(null);

/* ---------- identité ---------- */
function askName() {
  $('ovList').innerHTML = DATA.membres.map((n) => `<button type="button" data-n="${esc(n)}">${esc(n)}</button>`).join('');
  $('ovP').textContent = DATA.membres.length ? 'Touchez votre prénom, ou ajoutez-le pour rejoindre le groupe. Le groupe verra vos scores, jamais vos vidéos.' : 'Vous êtes le premier : indiquez votre prénom pour créer le groupe. Le groupe verra vos scores, jamais vos vidéos.';
  $('ov').hidden = false;
}
async function setMe(n) {
  n = n.trim().slice(0, 24);
  if (!n) return;
  const known = DATA.membres.find((m) => m.toLowerCase() === n.toLowerCase());
  ME = known || n;
  try { localStorage.setItem('defisMoi', ME); } catch { /* */ }
  $('ov').hidden = true;
  if (!known) {
    try { await db.addMembre(ME); } catch (e) { status('Inscription impossible : ' + e.message); }
  }
  refresh();
}
$('ovList').onclick = (e) => { const b = e.target.closest('[data-n]'); if (b) setMe(b.dataset.n); };
$('ovF').onsubmit = (e) => { e.preventDefault(); setMe($('ovN').value); };
$('bMe').onclick = askName;

/* ---------- exercice ---------- */
const TXT = {
  P: { t: 'Prêt pour vos pompes ?', ok: 'pompes valides', ko: 'refusées', rule: 'Chaque pompe est jugée sur la descente (angle minimal du coude) et le gainage (alignement épaule-hanche-cheville ≥ 155°).' },
  S: { t: 'Prêt pour vos squats ?', ok: 'squats valides', ko: 'refusés', rule: 'Chaque squat est jugé sur la profondeur (angle minimal du genou) et le buste (pas plus de 60° d\'inclinaison vers l\'avant). Debout, de profil.' },
  G: { t: 'Prêt pour le gainage ?', ok: 'gainage valide', ko: 'cassures', rule: 'Le chrono ne tourne que si le corps est droit : alignement épaule-hanche-cheville ≥ 160°. Sur les coudes ou bras tendus, au choix.' },
};
const THR = {
  P: [[90, 'Stricte : coude ≤ 90°'], [100, 'Standard : coude ≤ 100°', 1], [110, 'Débutant : coude ≤ 110°']],
  S: [[80, 'Stricte : genou ≤ 80°'], [95, 'Standard : genou ≤ 95°', 1], [110, 'Débutant : genou ≤ 110°']],
};
function setEx(x, keep) {
  if (!keep && ACT) setAct(null);
  if (EX === x) return;
  det.stop(false);
  EX = x;
  det.ex = x;
  for (const k of 'PGS') $('x' + k).setAttribute('aria-selected', x === k);
  $('thrW').hidden = x === 'G';
  $('thrL').textContent = x === 'S' ? 'Profondeur' : 'Descente';
  if (THR[x]) $('thr').innerHTML = THR[x].map((o) => `<option value="${o[0]}"${o[2] ? ' selected' : ''}>${o[1]}</option>`).join('');
  det.reset();
  idle();
}
for (const k of 'PGS') $('x' + k).onclick = () => setEx(k);
function idle() {
  const T = TXT[EX];
  $('eT').textContent = T.t;
  $('rule').textContent = T.rule;
  $('empty').hidden = false;
  $('hud').hidden = true;
  $('koBox').hidden = true;
  det.cue('');
  det.clear();
  $('cOkL').textContent = T.ok;
  $('cKoL').textContent = T.ko;
}

/* ---------- coach vocal ---------- */
const voice = createVoice(db.tts);
const coach = createCoach(voice);
function recordDuJour(ex) {
  const today = new Date().toDateString();
  let best = null;
  for (const s of DATA.seances) {
    if (s.exercice !== ex || !s.valeur || new Date(s.created_at).toDateString() !== today) continue;
    if (!best || s.valeur > best.v) best = { v: s.valeur, by: s.membre };
  }
  return best;
}
function drawVoice() {
  $('bVoix').textContent = voice.enabled ? 'Voix du coach : activée' : 'Voix du coach : coupée';
  $('bVoix').setAttribute('aria-pressed', voice.enabled);
}
$('bVoix').onclick = () => { voice.unlock(); voice.setEnabled(!voice.enabled); drawVoice(); if (voice.enabled) voice.say('Voix du coach activée.'); };
for (const id of ['bDemo', 'bLive', 'lCap', 'lImp']) $(id).addEventListener('pointerdown', () => voice.unlock());
drawVoice();

/* ---------- écran allumé pendant une série ---------- */
// Screen Wake Lock : Chrome Android, Safari iOS 16.4+ ; ignoré ailleurs sans erreur.
let wake = null, wantWake = false;
async function keepAwake(on) {
  wantWake = on;
  try {
    if (on && !wake && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      wake = await navigator.wakeLock.request('screen');
      wake.addEventListener('release', () => { wake = null; });
    } else if (!on && wake) {
      await wake.release();
      wake = null;
    }
  } catch { /* refusé (batterie faible, page en arrière-plan…) */ }
}
// Le navigateur relâche le verrou quand on quitte l'app : on le reprend au retour.
document.addEventListener('visibilitychange', () => { if (wantWake && document.visibilityState === 'visible') keepAwake(true); });

/* ---------- détection ---------- */
const det = createDetector({
  canvas: $('cv'), video: $('vid'), stage: $('stage'),
  thr: () => +$('thr').value,
  ui: {
    cue: (t, k) => { const c = $('cue'); c.hidden = !t; c.textContent = t || ''; c.className = 'cue ' + (k || ''); },
    count: (ok, ko, ex) => { $('cOk').textContent = CNT(ex) ? ok : mmss(ok); $('cKo').textContent = ko; },
    log: (n, d, ok, lab, why) => { const li = document.createElement('li'); li.innerHTML = `<span class="n">${n}</span><span class="d">${d}</span><span class="tag ${ok ? 'v' : 'x'}">${lab}<span> · ${why}</span></span>`; $('log').prepend(li); },
    status,
    started: () => {
      const c = DATA.defis.find((c) => c.id === ACT && c.par !== ME);
      keepAwake(true);
      coach.begin({ ex: EX, record: recordDuJour(EX), defi: c ? { v: c.valeur, by: c.par } : null, me: ME });
      $('log').innerHTML = ''; $('sum').classList.remove('on'); $('empty').hidden = true; $('hud').hidden = false; $('koBox').hidden = false; $('bStop').hidden = false; },
    stopped: () => { $('bStop').hidden = true; keepAwake(false); queueMicrotask(() => coach.end(true)); },
    event: (type, d) => { if (type === 'rep') coach.rep(d); else if (type === 'tick') coach.tick(d); else if (type === 'fault') coach.fault(d); },
    finished: (r) => { coach.end(false, r); summary(r); },
  },
});
det.ex = EX;
idle();

async function summary(r) {
  if (!ME) askName();
  const v = r.value;
  const c = DATA.defis.find((c) => c.id === ACT && c.par !== ME);
  $('sum').classList.add('on');
  if (CNT(EX)) {
    $('sumT').textContent = `${fmt(EX, v)} valide${v > 1 ? 's' : ''}`;
    $('sumP').textContent = r.n ? `${r.ko} refusé${EX === 'P' ? 'e' : ''}${r.ko > 1 ? 's' : ''} sur ${r.n} tentatives.${r.ko ? ' Le journal dit pourquoi.' : ' Série propre.'}` : 'Aucune rep détectée : vérifiez le cadrage (de profil, corps entier).';
  } else {
    $('sumT').textContent = `${mmss(v)} de gainage valide`;
    $('sumP').textContent = v ? `Plus long tenu sans cassure : ${mmss(r.best)}. ${r.ko} cassure${r.ko > 1 ? 's' : ''} de posture.` : 'Aucune planche détectée : vérifiez le cadrage.';
  }
  if (c) { const d = v - c.valeur; $('sumT').textContent += d >= 0 ? ' · défi relevé ✓' : ` · raté de ${short(EX, -d)}`; }

  const beat = !c || v > c.valeur;
  $('bNew').hidden = r.demo || !v || !beat;
  $('bNew').disabled = false;
  $('bNew').textContent = c ? `Relancer à ${fmt(EX, v)}` : `Défier le groupe : ${fmt(EX, v)}`;
  $('bNew').className = c ? 'sec' : 'pri';
  $('shr').hidden = r.demo || (!v && !c);
  $('shr').textContent = 'Partager sur WhatsApp';
  $('shr').href = c
    ? wa(v >= c.valeur ? `${defiDe(c)} relevé ✓ : ${fmt(EX, v)} (objectif ${fmt(EX, c.valeur)}).` : `${defiDe(c)} : ${fmt(EX, v)} sur ${fmt(EX, c.valeur)}, je retente bientôt.`, APP + '?defi=' + c.id)
    : wa(`Mon résultat du jour : ${fmt(EX, v)}${CNT(EX) ? ' valide' + (v > 1 ? 's' : '') : ''}${CNT(EX) && r.ko ? ` (${r.ko} refusé${EX === 'P' ? 'e' : ''}${r.ko > 1 ? 's' : ''} par la caméra)` : ''}. Qui fait mieux ?`);

  // Enregistrement automatique (pas pour les démos)
  if (r.demo || !ME) { if (r.demo) status('Démo : rien n\'est enregistré dans le groupe.'); return; }
  try {
    if (v) await db.addSeance(ME, EX, v, r.ko);
    if (c && (r.n || v)) await db.addResultat(c.id, ME, v);
    status(c ? 'Score partagé sur le défi. La vidéo, elle, reste sur votre téléphone.' : v ? 'Score partagé dans le fil du groupe. La vidéo, elle, reste sur votre téléphone.' : '');
  } catch (e) { status('Enregistrement impossible : ' + e.message); }
  refresh();
}

$('bNew').onclick = async () => {
  const v = det.result();
  if (!v || !ME) return;
  $('bNew').disabled = true;
  try {
    const d = await db.addDefi(ME, EX, v);
    setAct(null);
    $('bNew').textContent = 'Défi lancé ✓';
    $('shr').hidden = false;
    $('shr').textContent = 'Prévenir le groupe sur WhatsApp';
    $('shr').href = wa(`Nouveau défi : ${fmt(EX, v)}. À vous d'égaler ! 💪`, APP + '?defi=' + d.id);
    await refresh();
    $('board').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) { $('bNew').disabled = false; status('Impossible de lancer le défi : ' + e.message); }
};

/* ---------- commandes ---------- */
$('fCap').onchange = (e) => { det.playFile(e.target.files[0]); e.target.value = ''; };
$('fImp').onchange = (e) => { det.playFile(e.target.files[0]); e.target.value = ''; };
$('bLive').onclick = () => det.live();
$('bDemo').onclick = () => det.demo();
$('bStop').onclick = () => { det.stop(false); det.cue('Séance arrêtée'); };

/* ---------- démarrage ---------- */
(async () => {
  await refresh();
  if (!ME) askName();
  const id = new URLSearchParams(location.search).get('defi');
  if (id) openDefi(id);
  db.subscribe(refresh);
})();
