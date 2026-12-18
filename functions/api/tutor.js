// Cloudflare Pages Function: POST /api/tutor
// Body: { mode: "ask" | "mark", message: string }
// Returns: { reply: string }
//
// Set AI_API_KEY (and optionally AI_MODEL / AI_BASE_URL) in
// Cloudflare Pages > Settings > Environment variables to switch the
// real tutor on. Without a key this returns 501 and the front end
// falls back to its local demo brain. Never commit a real key.

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid JSON body.' }, 400);
  }
  const message = String(body.message || '').slice(0, 6000).trim();
  const mode = body.mode === 'mark' ? 'mark' : 'ask';
  if (!message) return json({ error: 'Message is required.' }, 400);

  if (!env.AI_API_KEY) {
    return json(
      { error: 'AI tutor is not configured yet. Add AI_API_KEY in Cloudflare Pages environment variables.' },
      501
    );
  }

  const base = env.AI_BASE_URL || 'https://api.openai.com/v1';
  const model = env.AI_MODEL || 'gpt-4o-mini';
  const system =
    mode === 'mark'
      ? 'You are ReviseAI, a friendly UK exam marker for GCSE, A-Level, AS Level and BTEC students. Mark the answer: give a score, what was good, what to fix, and one improved sentence. Be encouraging and specific.'
      : 'You are ReviseAI, a friendly UK revision tutor for GCSE, A-Level, AS Level and BTEC students. Explain clearly in short steps, use one example, and end with a quick check question.';

  const upstream = await fetch(base + '/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer ' + env.AI_API_KEY
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: message }
      ],
      max_tokens: 700
    })
  });

  if (!upstream.ok) {
    return json({ error: 'AI provider error (' + upstream.status + ').' }, 502);
  }
  const data = await upstream.json().catch(() => null);
  const reply = data && data.choices && data.choices[0] && data.choices[0].message
    ? data.choices[0].message.content
    : null;
  if (!reply) return json({ error: 'AI provider returned no reply.' }, 502);
  return json({ reply });
}

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { 'content-type': 'application/json' }
  });
}
