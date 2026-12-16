// Supabase Edge Function « tts » : relais vers Inworld TTS.
// La clé Inworld reste côté serveur (secret INWORLD_API_KEY), jamais dans l'app.
// Entrée : POST { "text": "..." }  →  Sortie : audio/mpeg

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée' }, 405);

  const key = Deno.env.get('INWORLD_API_KEY');
  if (!key) return json({ error: 'Secret INWORLD_API_KEY manquant dans Supabase' }, 500);

  let text = '';
  try {
    text = String((await req.json())?.text ?? '').trim();
  } catch {
    /* corps invalide */
  }
  // Phrases courtes uniquement : limite les abus et le coût.
  if (!text || text.length > 200) return json({ error: 'Texte vide ou trop long (200 caractères max)' }, 400);

  const r = await fetch('https://api.inworld.ai/tts/v1/voice', {
    method: 'POST',
    headers: { Authorization: `Basic ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      voiceId: Deno.env.get('INWORLD_VOICE') || 'Hélène',
      modelId: Deno.env.get('INWORLD_MODEL') || 'inworld-tts-1.5-max',
      audioConfig: { audioEncoding: 'MP3', sampleRateHertz: 24000 },
    }),
  });
  if (!r.ok) return json({ error: `Inworld a répondu ${r.status}`, detail: (await r.text()).slice(0, 300) }, 502);

  const { audioContent } = await r.json();
  if (!audioContent) return json({ error: 'Réponse Inworld sans audio' }, 502);
  const bytes = Uint8Array.from(atob(audioContent), (c) => c.charCodeAt(0));

  return new Response(bytes, {
    headers: { ...CORS, 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=31536000, immutable' },
  });
});
