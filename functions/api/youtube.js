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
  const re = /<(?:text|p)(?:\s[^>]*)?>([\s\S]*?)<\/(?:text|p)>/g;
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


export function extractCaptionTracks(html) {
  const i = html.indexOf('"captionTracks":');
  if (i < 0) return null;
  const start = html.indexOf('[', i);
  if (start < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let k = start; k < html.length; k++) {
    const c = html[k];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') { depth--; if (depth === 0) {
      try { return JSON.parse(html.slice(start, k + 1).replace(/\\u0026/g, '&')); }
      catch (e) { return null; }
    } }
  }
  return null;
}

const INNERTUBE_KEY = 'AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8';
const INNERTUBE_CLIENTS = [
  { clientName: 'IOS', clientVersion: '20.10.4', deviceModel: 'iPhone16,2', hl: 'en', gl: 'GB' },
  { clientName: 'ANDROID', clientVersion: '20.10.38', androidSdkVersion: 30, hl: 'en', gl: 'GB' }
];

function pickTrack(tracks) {
  return tracks.find(t => /^en/.test(t.languageCode || '') && t.kind !== 'asr')
    || tracks.find(t => /^en/.test(t.languageCode || ''))
    || tracks[0] || null;
}

async function innertubeTracks(id) {
  let botBlocked = false;
  for (const client of INNERTUBE_CLIENTS) {
    try {
      const r = await fetch('https://www.youtube.com/youtubei/v1/player?key=' + INNERTUBE_KEY, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          context: { client }, videoId: id, racyCheckOk: true, contentCheckOk: true,
          playbackContext: { contentPlaybackContext: { html5Preference: 'HTML5_PREF_WANTS' } }
        })
      });
      if (!r.ok) continue;
      const j = await r.json();
      const status = j && j.playabilityStatus && j.playabilityStatus.status;
      if (status === 'LOGIN_REQUIRED') { botBlocked = true; continue; }
      const tracks = (j && j.captions && j.captions.playerCaptionsTracklistRenderer &&
        j.captions.playerCaptionsTracklistRenderer.captionTracks) || [];
      const title = (j && j.videoDetails && j.videoDetails.title) || '';
      if (tracks.length) return { tracks, title, botBlocked };
      if (status === 'OK') return { tracks: [], title, botBlocked }; // genuinely no captions
    } catch (e) { /* try next client */ }
  }
  return { tracks: null, title: '', botBlocked };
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
    'accept-language': 'en-GB,en;q=0.9',
    'cookie': 'SOCS=CAI; CONSENT=YES+cb'
  };
  let title = '';
  let captionUrl = null;
  let botBlocked = false;
  let confirmedNoCaptions = false;

  // Primary: Innertube player API (IOS, then ANDROID) — watch-page HTML
  // from datacenter IPs usually has no captionTracks / LOGIN_REQUIRED.
  const inner = await innertubeTracks(id);
  botBlocked = inner.botBlocked;
  title = inner.title || title;
  if (inner.tracks && inner.tracks.length) {
    const pick = pickTrack(inner.tracks);
    if (pick && pick.baseUrl) captionUrl = pick.baseUrl.replace(/\\u0026/g, '&');
  } else if (inner.tracks && inner.tracks.length === 0) {
    confirmedNoCaptions = true;
  }

  // Fallback: mobile then desktop watch page HTML (mobile page more
  // often includes captionTracks for datacenter IPs).
  if (!captionUrl && !confirmedNoCaptions) {
    const mobileHeaders = Object.assign({}, headers, {
      'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
    });
    for (const [host, hdrs] of [['m.youtube.com', mobileHeaders], ['www.youtube.com', headers]]) {
      if (captionUrl) break;
      try {
        const page = await fetch('https://' + host + '/watch?v=' + id + '&hl=en', { headers: hdrs });
        if (!page.ok) continue;
        const html = await page.text();
        if (!title) {
          const tm = html.match(/<title>([^<]*)<\/title>/);
          if (tm) title = tm[1].replace(/\s*-\s*YouTube\s*$/, '')
            .replace(/&amp;/g, '&').replace(/&#39;/g, "'").trim();
        }
        if (/"status":"LOGIN_REQUIRED"/.test(html)) botBlocked = true;
        const tracks = extractCaptionTracks(html);
        if (tracks && tracks.length) {
          const pick = pickTrack(tracks);
          if (pick && pick.baseUrl) captionUrl = pick.baseUrl.replace(/\\u0026/g, '&');
        }
      } catch (e) { /* try next host */ }
    }
  }
  if (!captionUrl && !confirmedNoCaptions) {
    try {
      const list = await fetch('https://www.youtube.com/api/timedtext?type=list&v=' + id, { headers });
      const xml = await list.text();
      const tracks = [...xml.matchAll(/<track[^>]*lang_code="([^"]+)"[^>]*>/g)];
      const en = tracks.find(t => /^en/.test(t[1])) || tracks[0];
      if (en) captionUrl = 'https://www.youtube.com/api/timedtext?v=' + id +
        '&lang=' + encodeURIComponent(en[1]);
    } catch (e) { /* honest error below */ }
  }
  if (!captionUrl) {
    if (botBlocked && !confirmedNoCaptions) {
      return json({ error: 'YouTube is blocking caption access for that video from our server ' +
        '(sign-in/bot check), even though it may have subtitles. Try another video, ' +
        'or paste notes instead.' }, 502);
    }
    return json({ error: 'No captions found for that video, so there is no transcript to card. ' +
      'Try a video with subtitles/CC, or paste notes instead.' }, 422);
  }
  try {
    const abs = captionUrl.startsWith('/') ? 'https://www.youtube.com' + captionUrl : captionUrl;
    const base = abs.replace(/([?&])fmt=[^&]*/g, '$1').replace(/[?&]$/, '');
    const sep = base.includes('?') ? '&' : '?';
    let transcript = '';
    for (const u of [base + sep + 'fmt=json3', base, base + sep + 'fmt=srv3']) {
      if (transcript) break;
      try {
        const cap = await fetch(u, { headers });
        if (!cap.ok) continue;
        const text = await cap.text();
        if (!text) continue;
        try { transcript = parseCaptionJson3(JSON.parse(text)); }
        catch (e) { transcript = parseCaptionXml(text); }
      } catch (e) { /* try next format */ }
    }
    transcript = transcript.replace(/\s+/g, ' ').trim();
    if (transcript.length < 80) {
      return json({ error: botBlocked ? 'YouTube blocked caption download for that video from our server. Try another video, or paste notes instead.' : 'Captions were too short to make useful cards from.' }, botBlocked ? 502 : 422);
    }
    return json({ title, transcript: transcript.slice(0, 30000) });
  } catch (e) {
    return json({ error: 'Caption download failed — try again in a minute.' }, 502);
  }
}
