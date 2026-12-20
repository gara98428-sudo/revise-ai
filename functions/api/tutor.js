// Cloudflare Pages Function: POST /api/tutor
// Body: { mode: "ask" | "mark" | "flashcards", message: string,
//         history?: [{role: "user"|"assistant", content: string}],
//         context?: { course?: string, snippets?: string[] } }
// Returns: { reply: string }            (ask / mark)
//          { cards: [{q, a}, ...] }     (flashcards)
//
// Set AI_API_KEY (and optionally AI_MODEL / AI_BASE_URL) in
// Cloudflare Pages > Settings > Environment variables to switch the
// real tutor on. Without a key this returns 501 and the front end
// falls back to its local demo brain / local flashcard rules.
// Never commit a real key. Every call costs money — see README for
// rate-limit / quota guidance before publicising.

const LIMITS = { ask: 4000, mark: 12000, flashcards: 20000 };
const MAX_TOKENS = { ask: 700, mark: 900, flashcards: 1400 };

/* Best-effort per-IP soft rate limit. In-memory per isolate only —
   it resets on cold starts and is NOT a hard quota. For a hard limit
   add a Cloudflare WAF rate-limiting rule on /api/tutor (README). */
const hits = new Map(); // ip -> [timestamps]
const RATE_MAX = 20, RATE_WINDOW_MS = 10 * 60 * 1000;
function rateLimited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter(t => now - t < RATE_WINDOW_MS);
  arr.push(now);
  hits.set(ip, arr);
  if (hits.size > 5000) hits.clear();
  return arr.length > RATE_MAX;
}

export function validateBody(body) {
  if (!body || typeof body !== 'object') return { error: 'Invalid JSON body.' };
  const mode = ['ask', 'mark', 'flashcards'].includes(body.mode) ? body.mode : 'ask';
  const message = String(body.message || '').trim();
  if (!message) return { error: 'Message is required.' };
  if (message.length > LIMITS[mode]) {
    return { error: 'Message is too long (max ' + LIMITS[mode] + ' characters for ' + mode + ' mode).' };
  }
  const ctx = (body.context && typeof body.context === 'object') ? body.context : {};
  const course = String(ctx.course || '').slice(0, 120).trim();
  const snippets = Array.isArray(ctx.snippets)
    ? ctx.snippets.slice(0, 5).map(s => String(s || '').slice(0, 1200).trim()).filter(Boolean)
    : [];
  /* Conversation memory: last 12 turns, each capped, roles allowlisted.
     The final user turn duplicates `message` in our client, so drop a
     trailing identical user entry to avoid sending it twice. */
  let history = Array.isArray(body.history)
    ? body.history.slice(-12)
        .filter(h => h && (h.role === 'user' || h.role === 'assistant'))
        .map(h => ({ role: h.role, content: String(h.content || '').slice(0, 2000).trim() }))
        .filter(h => h.content)
    : [];
  if (history.length && history[history.length - 1].role === 'user' &&
      history[history.length - 1].content === message.slice(0, 2000)) {
    history = history.slice(0, -1);
  }
  return { mode, message, course, snippets, history };
}

export function parseCards(text) {
  if (!text) return null;
  const cleaned = String(text).replace(/```(?:json)?/gi, '').trim();
  const start = cleaned.indexOf('['), end = cleaned.lastIndexOf(']');
  if (start < 0 || end <= start) return null;
  let arr;
  try { arr = JSON.parse(cleaned.slice(start, end + 1)); } catch (e) { return null; }
  if (!Array.isArray(arr)) return null;
  const cards = arr
    .map(c => c && typeof c === 'object'
      ? { q: String(c.q || c.question || c.front || '').slice(0, 300).trim(),
          a: String(c.a || c.answer || c.back || '').slice(0, 600).trim() }
      : null)
    .filter(c => c && c.q && c.a)
    .slice(0, 30);
  return cards.length ? cards : null;
}

function systemPrompt(mode, course, snippets) {
  const grounding = snippets.length
    ? '\nGround your answer in these excerpts from the student\'s subject notes' +
      (course ? ' (' + course + ')' : '') +
      '. If they do not cover the question, say so briefly, then answer from general knowledge:\n---\n' +
      snippets.join('\n---\n') + '\n---'
    : (course ? '\nThe student is studying: ' + course + '.' : '');
  if (mode === 'mark') {
    return 'You are ReviseAI, a friendly UK exam marker for GCSE, A-Level, AS Level and BTEC students. ' +
      'Mark the answer: give a score, what was good, what to fix, and one improved sentence. ' +
      'When BTEC criteria codes (like A.P1, B.M2, AB.D1) are given, judge each criterion separately as met or not yet met and say exactly what evidence is missing. ' +
      'Never invent statistics, case-study facts or evidence for the student; if evidence would help, say what kind to find. ' +
      'Give feedback only — never write or rewrite the student assessed work for them. ' +
      'Be encouraging and specific.' + grounding;
  }
  if (mode === 'flashcards') {
    return 'You are ReviseAI. Turn the student\'s notes into revision flashcards. ' +
      'Reply with ONLY a JSON array, no other text, of up to 30 objects like ' +
      '[{"q":"question","a":"answer"}]. Questions must be self-contained, answers short ' +
      '(one or two sentences), UK GCSE/A-Level/BTEC level.' + grounding;
  }
  return 'You are ReviseAI, a friendly UK revision tutor for GCSE, A-Level, AS Level and BTEC students. ' +
    'Explain clearly in short steps, use one example, and end with a quick check question.' + grounding;
}

export async function onRequestPost({ request, env }) {
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  if (rateLimited(ip)) {
    return json({ error: 'Too many requests — wait a few minutes and try again.' }, 429);
  }
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Invalid JSON body.' }, 400); }
  const v = validateBody(body);
  if (v.error) return json({ error: v.error }, 400);

  if (!env.AI_API_KEY) {
    return json(
      { error: 'AI tutor is not configured yet. Add AI_API_KEY in Cloudflare Pages environment variables.' },
      501
    );
  }

  const base = String(env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const model = env.AI_MODEL || 'gpt-6-luna';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 25000);
  let upstream;
  try {
    upstream = await fetch(base + '/chat/completions', {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer ' + env.AI_API_KEY
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt(v.mode, v.course, v.snippets) },
          ...v.history,
          { role: 'user', content: v.message }
        ],
        max_tokens: MAX_TOKENS[v.mode]
      })
    });
  } catch (e) {
    clearTimeout(timer);
    const timedOut = e && e.name === 'AbortError';
    return json({ error: timedOut ? 'AI tutor timed out. Try again.' : 'Could not reach the AI provider.' },
                timedOut ? 504 : 502);
  }
  clearTimeout(timer);

  if (upstream.status === 429) {
    return json({ error: 'AI tutor is busy (provider rate limit). Try again in a minute.' }, 429);
  }
  if (!upstream.ok) {
    /* Never forward the provider body — it can echo request details. */
    return json({ error: 'AI provider error (' + upstream.status + ').' }, 502);
  }
  const data = await upstream.json().catch(() => null);
  const reply = data && data.choices && data.choices[0] && data.choices[0].message
    ? data.choices[0].message.content : null;
  if (!reply) return json({ error: 'AI provider returned no reply.' }, 502);

  if (v.mode === 'flashcards') {
    const cards = parseCards(reply);
    if (!cards) return json({ error: 'AI returned no usable flashcards.' }, 502);
    return json({ cards });
  }
  return json({ reply });
}

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
  });
}
