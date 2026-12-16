// Accès aux données : Supabase si les variables d'environnement sont présentes,
// sinon un mode local (localStorage) pour que l'app tourne dès l'import dans Bolt.
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const online = Boolean(url && key);
const sb = online ? createClient(url, key) : null;
// Fonction Supabase qui relaie Inworld TTS (la clé Inworld reste côté serveur)
export const tts = online ? { url: `${url.replace(/\/$/, '')}/functions/v1/tts`, key } : { url: null, key: null };

/* ---------- mode local ---------- */
const LK = 'defisGroupeLocal';
const emptyDb = () => ({ membres: [], defis: [], resultats: [], seances: [] });
function readLocal() {
  try { return { ...emptyDb(), ...JSON.parse(localStorage.getItem(LK)) }; } catch { return emptyDb(); }
}
function writeLocal(db) {
  try { localStorage.setItem(LK, JSON.stringify(db)); } catch { /* stockage indisponible */ }
}
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
const now = () => new Date().toISOString();

/* ---------- lecture ---------- */
// Renvoie { membres: [nom], defis: [{id, par, exercice, valeur, created_at, res: {nom: meilleur}}], seances: [...] }
export async function load() {
  let membres, defis, resultats, seances;
  if (online) {
    const since = new Date(Date.now() - 2 * 864e5).toISOString();
    const [m, d, r, s] = await Promise.all([
      sb.from('membres').select('nom, created_at').order('created_at'),
      sb.from('defis').select('*').order('created_at', { ascending: false }).limit(30),
      sb.from('resultats').select('defi_id, membre, valeur'),
      sb.from('seances').select('*').gte('created_at', since).order('created_at', { ascending: false }).limit(60),
    ]);
    for (const x of [m, d, r, s]) if (x.error) throw x.error;
    membres = m.data; defis = d.data; resultats = r.data; seances = s.data;
  } else {
    ({ membres, defis, resultats, seances } = readLocal());
    defis = [...defis].sort((a, b) => b.created_at.localeCompare(a.created_at));
    seances = [...seances].sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  const best = {};
  for (const r of resultats) {
    const k = r.defi_id;
    best[k] ??= {};
    best[k][r.membre] = Math.max(best[k][r.membre] ?? 0, r.valeur);
  }
  return {
    membres: membres.map((m) => m.nom),
    defis: defis.map((d) => ({ ...d, res: best[d.id] || {} })),
    seances,
  };
}

/* ---------- écriture ---------- */
async function insert(table, row) {
  if (online) {
    const { data, error } = await sb.from(table).insert(row).select().single();
    if (error) throw error;
    return data;
  }
  const db = readLocal();
  const full = { id: uid(), created_at: now(), ...row };
  db[table].push(full);
  writeLocal(db);
  return full;
}

export async function addMembre(nom) {
  if (online) {
    const { error } = await sb.from('membres').upsert({ nom }, { onConflict: 'nom', ignoreDuplicates: true });
    if (error) throw error;
    return;
  }
  const db = readLocal();
  if (!db.membres.some((m) => m.nom.toLowerCase() === nom.toLowerCase())) {
    db.membres.push({ nom, created_at: now() });
    writeLocal(db);
  }
}

export const addDefi = (par, exercice, valeur) => insert('defis', { par, exercice, valeur });
export const addResultat = (defi_id, membre, valeur) => insert('resultats', { defi_id, membre, valeur });
export const addSeance = (membre, exercice, valeur, refus) => insert('seances', { membre, exercice, valeur, refus });

export async function delDefi(id) {
  if (online) {
    const { error } = await sb.from('defis').delete().eq('id', id);
    if (error) throw error;
    return;
  }
  const db = readLocal();
  db.defis = db.defis.filter((d) => d.id !== id);
  db.resultats = db.resultats.filter((r) => r.defi_id !== id);
  writeLocal(db);
}

/* ---------- temps réel ---------- */
export function subscribe(cb) {
  if (!online) {
    window.addEventListener('storage', (e) => e.key === LK && cb());
    return;
  }
  let t;
  const later = () => { clearTimeout(t); t = setTimeout(cb, 300); };
  sb.channel('groupe')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'defis' }, later)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'resultats' }, later)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'seances' }, later)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'membres' }, later)
    .subscribe();
}
