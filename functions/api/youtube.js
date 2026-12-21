// Cloudflare Pages Function: POST /api/youtube { url }
// Fetches the video's caption track (YouTube timedtext) server-side and
// returns { title, transcript }. Honest errors when a video has no
// captions — never invents a transcript.

const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter(t => now - t < 10 * 60 * 1000);
  arr.push(now);
  hits.set(ip, arr);
  if (hits.size > 5000) hits.clear();
  return arr.length > 20;
}

export function videoIdFromUrl(url) {
  const s = String(url || '').trim();
  const m = s.match(/(?:youtube\.com\/(?:watch\?[^#]*v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,20})/);
  if (m) return m[1];
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  return null;
}

export function parseCaptionXml(xml) {
  const decode = t => t
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
  const parts = [];
  const re = /<text[^>]*>([\s\S]*?)<\/text>/g;
  let m;
  while ((m = re.exec(xml)) !== null) {
    const t = decode(m[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    if (t) parts.push(t);
  }
  return parts.join(' ');
}

export function parseCaptionJson3(json) {
  const parts = [];
  for (const ev of (json && json.events) || []) {
    const t = (ev.segs || []).map(s => s.utf8 || '').join('').replace(/\s+/g, ' ').trim();
    if (t) parts.push(t);
  }
  return parts.join(' ');
}

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status: status || 200,
    headers: { 'content-type': 'application/json' }
  });
}

export async function onRequestPost(context) {
  const ip = context.request.headers.get('cf-connecting-ip') || 'unknown';
  if (rateLimited(ip)) return json({ error: 'Too many requests — wait a few minutes.' }, 429);
  let body = null;
  try { body = await context.request.json(); } catch (e) {}
  const id = videoIdFromUrl(body && body.url);
  if (!id) return json({ error: 'That does not look like a YouTube link.' }, 400);

  const headers = {
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
    'accept-language': 'en-GB,en;q=0.9'
  };
  let title = '';
  let captionUrl = null;
  try {
    const page = await fetch('https://www.youtube.com/watch?v=' + id + '&hl=en', { headers });
    if (!page.ok) return json({ error: 'YouTube would not load that video (status ' + page.status + ').' }, 502);
    const html = await page.text();
    const tm = html.match(/<title>([^<]*)<\/title>/);
    if (tm) title = tm[1].replace(/\s*-\s*YouTube\s*$/, '')
      .replace(/&amp;/g, '&').replace(/&#39;/g, "'").trim();
    const cm = html.match(/"captionTracks":(\[.*?\])/);
    if (cm) {
      try {
        const tracks = JSON.parse(cm[1].replace(/\\u0026/g, '&'));
        const pick = tracks.find(t => /^en/.test(t.languageCode || '') && t.kind !== 'asr')
          || tracks.find(t => /^en/.test(t.languageCode || ''))
          || tracks[0];
        if (pick && pick.baseUrl) captionUrl = pick.baseUrl.replace(/\\u0026/g, '&');
      } catch (e) { /* fall through to timedtext list */ }
    }
  } catch (e) {
    return json({ error: 'Could not reach YouTube from the server.' }, 502);
  }
  if (!captionUrl) {
    // Fallback: the public timedtext track list.
    try {
      const list = await fetch(
        'https://www.youtube.com/api/timedtext?type=list&v=' + id, { headers });
      const xml = await list.text();
      const tracks = [...xml.matchAll(/<track[^>]*lang_code="([^"]+)"[^>]*>/g)];
      const en = tracks.find(t => /^en/.test(t[1])) || tracks[0];
      if (en) captionUrl = 'https://www.youtube.com/api/timedtext?v=' + id +
        '&lang=' + encodeURIComponent(en[1]);
    } catch (e) { /* honest error below */ }
  }
  if (!captionUrl) {
    return json({ error: 'No captions found for that video, so there is no transcript to card. ' +
      'Try a video with subtitles/CC, or paste notes instead.' }, 422);
  }
  try {
    const sep = captionUrl.includes('?') ? '&' : '?';
    const cap = await fetch(captionUrl + sep + 'fmt=json3', { headers });
    let transcript = '';
    if (cap.ok) {
      const text = await cap.text();
      try { transcript = parseCaptionJson3(JSON.parse(text)); }
      catch (e) { transcript = parseCaptionXml(text); }
    }
    if (!transcript) {
      const cap2 = await fetch(captionUrl, { headers });
      if (cap2.ok) transcript = parseCaptionXml(await cap2.text());
    }
    transcript = transcript.replace(/\s+/g, ' ').trim();
    if (transcript.length < 80) {
      return json({ error: 'Captions were too short to make useful cards from.' }, 422);
    }
    return json({ title, transcript: transcript.slice(0, 30000) });
  } catch (e) {
    return json({ error: 'Caption download failed — try again in a minute.' }, 502);
  }
}
