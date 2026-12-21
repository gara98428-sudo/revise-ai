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

/* BTEC criteria marking is detected from the request itself: the
   coursework coach prompt, or criteria codes (A.P1, B.M2, AB.D1...).
   BTEC units are judged met / not yet per criterion — they carry no
   marks — so this mode gets a stricter prompt AND a server-side guard
   on the reply (audit 21 Dec 2026: the model invented "Score 4/15,
   each criterion worth 5 marks", statistics and rewritten sentences
   despite the old prompt forbidding invented evidence). */
export function isBtecMarking(mode, message) {
  if (mode !== 'mark') return false;
  const m = String(message || '');
  return /COURSEWORK CRITERIA CHECK/i.test(m) ||
    /\b[A-Z]{1,3}\.[PMD]\d+\b/.test(m) ||
    /\bcriteri(a|on)\b/i.test(m) && /\bBTEC\b/i.test(m);
}

/* Guard: strip anything the model was told not to produce, so a
   prompt slip never reaches the student. Removes, line by line and
   sentence by sentence within kept lines:
   - numeric scores / totals / marks-per-criterion / predicted grades
   - "improved/rewritten/example sentence" offers (rewriting assessed work)
   - figures (numbers, %, money) that appear nowhere in the student's
     own message — i.e. invented statistics/evidence. Criteria codes
     and numbers the student supplied are kept. */
export function sanitizeBtecMarking(reply, message) {
  const supplied = new Set(
    (String(message || '').match(/\d[\d,]*(?:\.\d+)?/g) || [])
      .map(n => n.replace(/,/g, '')));
  const badLine = /\b(score|total|marks?|grade)\b[^.\n]*\d|\d+\s*(?:\/|out of)\s*\d+|worth\s+\d+|predicted grade|improved sentence|rewritten|rewrite|example sentence|try (?:writing|this)|you could (?:write|say)/i;
  const hasInventedFigure = text => {
    const figures = text.replace(/^\s*(?:[-*•]\s*)?\d+[.)]\s*/, '')
      .replace(/\b[A-Z]{1,3}\.[PMD]\d+\b/g, '')
      .match(/\d[\d,]*(?:\.\d+)?\s*%?/g) || [];
    return figures.some(f => !supplied.has(f.replace(/[,%\s]/g, '')));
  };
  const kept = [];
  for (const line of String(reply || '').split('\n')) {
    if (!line.trim()) { kept.push(line); continue; }
    if (badLine.test(line)) continue;
    if (!hasInventedFigure(line)) { kept.push(line); continue; }
    /* Keep the sentences in the line that carry no invented figure. */
    const sentences = line.match(/[^.!?]+[.!?]+\s*/g) || [line];
    const clean = sentences.filter(x => !badLine.test(x) && !hasInventedFigure(x));
    if (clean.length) kept.push(clean.join('').trim());
  }
  const out = kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return out || 'Feedback only: check each criterion above against your draft — ' +
    'met only where you can point to your own evidence, not yet where you cannot. ' +
    'No score is given: BTEC criteria are met or not yet, not marked out of a total.';
}

export function systemPrompt(mode, course, snippets, message) {
  const grounding = snippets.length
    ? '\nGround your answer in these excerpts from the student\'s subject notes' +
      (course ? ' (' + course + ')' : '') +
      '. If they do not cover the question, say so briefly, then answer from general knowledge:\n---\n' +
      snippets.join('\n---\n') + '\n---'
    : (course ? '\nThe student is studying: ' + course + '.' : '');
  if (mode === 'mark' && isBtecMarking(mode, message)) {
    return 'You are ReviseAI, a BTEC examiner giving FEEDBACK ONLY on a student draft. ' +
      'For EACH criterion given, reply with exactly: the criterion code, MET or NOT YET, ' +
      'a short quote from the student draft as evidence (or "no evidence found"), and one next fix described in your own words. ' +
      'BTEC criteria are met or not yet — they are NOT worth marks. NEVER give a numeric score, a total, marks per criterion, a percentage, or a predicted grade. ' +
      'NEVER invent statistics, company facts, case-study detail or evidence; if evidence would help, say what kind the student should find and cite themselves. ' +
      'NEVER write, rewrite, improve or provide example sentences for the student to copy — assessed work must stay in the student own words. ' +
      'Finish with the single highest-value fix. Be encouraging and specific.' + grounding;
  }
  if (mode === 'mark') {
    return 'You are ReviseAI, a friendly UK exam marker for GCSE, A-Level and AS Level students. ' +
      'Mark the answer: what was good, what was missing, and one next step to try in your own words. ' +
      'Only give a numeric score if the question total marks are stated in the message, and never invent a total or mark scheme. ' +
      'Never invent statistics, case-study facts or evidence for the student; if evidence would help, say what kind to find. ' +
      'Give feedback only — never write or rewrite the student assessed work for them, and never provide an improved sentence to copy. ' +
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
          { role: 'system', content: systemPrompt(v.mode, v.course, v.snippets, v.message) },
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
  const guarded = isBtecMarking(v.mode, v.message)
    ? sanitizeBtecMarking(reply, v.message) : reply;

  if (v.mode === 'flashcards') {
    const cards = parseCards(reply);
    if (!cards) return json({ error: 'AI returned no usable flashcards.' }, 502);
    return json({ cards });
  }
  return json({ reply: guarded });
}

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
  });
}
