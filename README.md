# ReviseAI — recreation v3

A clean recreation of **reviseaii.co.uk** (the owner's own Lovable site),
built because the original Lovable account could not be accessed.
Plain HTML/CSS/JS single-page app, **no build step**, Cloudflare Pages ready —
the same shape as `~/workspace/vert-lab-website`.

Based on the live-site study of 18 Dec 2026
(`~/workspace/goals/reviseai-transfer-from-lovable/hidden_files/live-site-study-2026-12-18.md`):
landing page and auth match the studied original (copy, extracted design
tokens, Fredoka + Nunito, system-following theme, and the owner's original
mascot/logo artwork). v3 translates the original's exact Tailwind classes
(container 1400px/24px padding, button variants/sizes, hero/auth spacing,
feature icon colours, pill, closing card, footer) rather than approximating.
The logged-in app was never observed, so it is built from the landing
page's claims with working local demo data.

## Files

| File | What it is |
|---|---|
| `index.html` | Shell, meta/OG tags, fonts (Fredoka + Nunito) |
| `assets.js` | Original mascot + logo as embedded WebP data URIs (~119 KB text). Binary PNGs cannot go through the text-only GitHub push, so they are embedded here instead of kept as files |
| `styles.css` | Design tokens, dark/light themes, landing/auth/app styles |
| `app.js` | Router, landing, auth, dashboard, planner, flashcards, Learn, tutor, quizzes, leaderboard |
| `favicon.svg` | Pre-JS favicon fallback; JS swaps in the embedded original logo |
| `_redirects` | SPA fallback `/* /index.html 200` — fixes the original's Netlify 404 on `/auth` refresh |
| `_headers` | Basic security headers |
| `robots.txt`, `sitemap.xml` | SEO basics |
| `functions/api/tutor.js` | Cloudflare Pages Function stub for the real AI tutor |

## Run locally

Any static server with SPA fallback works, e.g.:

```sh
cd ~/workspace/reviseai-website
npx serve .          # or: python3 -m http.server (no SPA fallback: /auth refresh will 404)
```

Open the printed URL, sign up with any email/password (demo account),
and you land in the app. Data is stored in your browser's localStorage.

## Deploy to Cloudflare Pages (when approved — not done yet)

1. Push this folder to a GitHub repo (e.g. `reviseai-website`).
2. Cloudflare dashboard → Workers & Pages → Create → Pages → Connect to Git.
3. Build command: *(none)* · Output directory: `/` (root).
4. Deploy, test on the `*.pages.dev` staging URL first:
   landing, `/auth?mode=signup`, `/auth?mode=login`, refresh on `/auth`
   (must not 404), sign up, every app section.
5. Only then attach `reviseaii.co.uk` + `www` as custom domains
   (add the zone to Cloudflare and switch nameservers at the registrar).
   Keep the Lovable/Netlify original live until staging passes.

## Demo vs real

**Working now (front end, localStorage):**
- Landing + auth exactly as studied; sign-up/log-in/forgot-password UI,
  mode switching keeps the email, toasts, native validation.
- Dashboard (streak, XP, weak topics, weekly progress chart).
- Exam Ready planner: add subject/level/date → generated session plan.
- Flashcards: generate decks from pasted notes (simple local rules),
  flip + know/don't-know, CSV import (Anki/Quizlet exports as CSV).
- Learn: 12 sample spec-matched lessons, level filter, completion XP.
- Quizzes: 8-question mixed mock, instant marking, saved scores.
- Friends leaderboard with demo students + your XP.
- AI Tutor chat UI with a small local rule-based brain + demo marking.

**Demo only — replace before real users:**
- Accounts: stored in localStorage with a non-cryptographic hash.
  **Not secure, not shared between devices.** Replace with Supabase Auth
  (the original almost certainly used it) + Postgres tables for
  decks/exams/XP/friends, with row-level security.
- AI tutor/marking/flashcard generation: local rules until an AI key is set.
- Leaderboard students are made up; weak topics are seeded.
- YouTube → flashcards and Excel import are not built yet.

## Switching the real AI tutor on

`functions/api/tutor.js` already calls an OpenAI-compatible
chat-completions API. In Cloudflare Pages → Settings →
Environment variables (Production), add:

- `AI_API_KEY` — your provider key (**secret: dashboard only, never in git/chat**)
- `AI_MODEL` — optional, defaults to `gpt-4o-mini`
- `AI_BASE_URL` — optional, defaults to `https://api.openai.com/v1`

Redeploy. Without the key the endpoint returns a clear
"not configured" 501 and the UI falls back to the demo brain.
Add rate limiting / per-user quotas before publicising it — every
call costs money.

## Next steps

1. Approve v3 look/feel against the live site at mobile and desktop widths.
2. Create the GitHub repo + Cloudflare Pages staging deploy.
3. Supabase project: auth + data tables; swap the localStorage layer
   in `app.js` (`users()`, `data()`, `saveData()`) for Supabase calls.
4. AI key in Cloudflare; wire flashcard generation + marking to it.
5. Legal pages (privacy/terms) — the original had none.
6. Domain move: Cloudflare zone + nameservers, attach custom domains,
   verify, then retire the Lovable/Netlify original.
