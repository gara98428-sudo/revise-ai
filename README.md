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
| `backend.js` | Supabase Auth + data sync via direct REST fetch (no CDN/build step); demo fallback when unconfigured |
| `supabase/schema.sql` | Tables, RLS policies, signup trigger, leaderboard view — paste into Supabase SQL editor |
| `tools/test-backend.mjs` | Mock tests: config fallback, auth shaping, sync, tutor validation (`node tools/test-backend.mjs`) |
| `tools/validate-courses.mjs` | Checks all 203 offered courses, overlays, BTEC criteria, counts and backend wiring |
| `favicon.svg` | Pre-JS favicon fallback; JS swaps in the embedded original logo |
| `_redirects` | SPA fallback `/* /index.html 200` — fixes the original's Netlify 404 on `/auth` refresh |
| `_headers` | Basic security headers |
| `robots.txt`, `sitemap.xml` | SEO basics |
| `functions/api/tutor.js` | Cloudflare Pages Function: AI tutor ask/mark/flashcards (501 until `AI_API_KEY` set) |
| `functions/api/config.js` | Cloudflare Pages Function: public frontend config from env (Supabase URL + anon key, AI on/off) |
| `data/` | Student-facing subject backend JSON (generated, minified): `catalog.json`, one slim core per subject under `data/<level>/<slug>.json`, board overlays under `data/overlays/…` |
| `tools/build-data.py` | Regenerates `data/` from `~/workspace/reviseai-content-library/` |

## Run locally

Any static server with SPA fallback works, e.g.:

```sh
cd ~/workspace/reviseai-website
npx serve .          # or: python3 -m http.server (no SPA fallback: /auth refresh will 404)
```

Open the printed URL, sign up with any email/password (demo account),
and you land in the app. Data is stored in your browser's localStorage.

## Deploy to Cloudflare Pages (done 2026-12-18)

Pushed to `gara98428-sudo/revise-ai` (v3 commit `a7f9243`) and deployed
as Cloudflare Pages staging: https://revise-ai-4sc.pages.dev/
(build command: none · output directory: `/`). Final same-size mobile
dark comparison against the original judged landing and auth ~99%
indistinguishable; desktop and light-theme side-by-side not yet verified.

Still to do, only with the owner's approval: attach `reviseaii.co.uk` +
`www` as custom domains (add the zone to Cloudflare and switch
nameservers at the registrar). Live site is on Netlify with DNS at
Phase 8 — keep it live until staging is tested and the move is approved.

## Subject backend data

The logged-in app runs on the real ReviseAI content library: 26 BTEC
subjects, 25 GCSE and 27 A-level subjects, 84 live GCSE + 93 live A-level
board courses (AQA / Pearson Edexcel / OCR / WJEC Eduqas; 31 board/subject
combinations that do not exist are flagged not-offered in the catalog and
never shown in the picker). Each subject core ships once; the board overlay
(spec code, papers, board differences, official links) loads on top and is
shown in the subject picker, Learn, Quizzes, Planner and Coursework Coach.
Validate every course file with `node tools/validate-courses.mjs`.

Rebuild after editing the content library:

```sh
python3 tools/build-data.py   # reads ../reviseai-content-library (or $REVISEAI_CONTENT_LIBRARY)
```

## Demo vs real

**Working now:**
- Landing + auth exactly as studied; sign-up/log-in/forgot-password UI,
  mode switching keeps the email, toasts, native validation.
- Dashboard (forgiving streak with earned freezes + free repair, XP,
  readiness-by-unit red/amber/green from real outcomes, weekly chart).
- Course picker (Level → Board → Subject, offered courses only) shared by
  Flashcards, Learn, Quizzes, Tutor and Planner; choice saved per user.
- Exam Ready planner: pick subject + exam date → session plan built from
  the subject's real topics.
- Flashcards: shuffled subject deck (optional topic filter) plus decks
  generated from pasted notes (AI when keyed, local rules otherwise),
  flip + know/don't-know, CSV import (Anki/Quizlet exports as CSV).
- Learn: real topic → subtopic lessons with notes, key points, examples,
  exam tips and misconceptions, board overlay (spec code/papers), glossary,
  formulas and required practicals; +15 XP per completed subtopic.
- Quizzes: 10 questions sampled from the subject backend (topic filter /
  questions-by-topic, plus Learn "Practise this topic"), reveal marking
  points/model answer, self-mark Got it / Missed, saved scores.
- Wrong Answers + spaced resurface: every flashcard/quiz outcome recorded
  per course+topic; missed items resurface next session, then 1/3/7/14
  days; Memory Strength meter per course. All free, no hearts/caps.
- Coursework Coach (BTEC, `/app/coursework`): internal units, learning
  aims, P/M/D criteria checklist with ticks + progress, draft check via
  `/api/tutor` marking mode with criteria in context (local keyword-
  coverage fallback until AI key). Integrity guardrail in UI + prompt:
  feedback only, never writes/rewrites assessed work. Detailed criteria
  load from `data/criteria/<slug>.json`, exported by `tools/build-data.py`
  from `backend/criteria.json` in the content library when present;
  until then the page shows grade descriptors + unit guidance.
- Set-Task Simulator (`/app/set-tasks`): timed Part A planning (notes
  visible in Part B) → Part B write-up → self-mark vs grade descriptors
  and marking points. Featured: Business Units 2/6, Applied Science
  Unit 3; generic engine for any external unit. Practice timings are
  labelled as practice.
- RQF vs AAQ suite warning in the course picker and BTEC pages.
- Friends leaderboard: real XP rankings when Supabase is on, demo
  students otherwise.
- Account page (`/app/account`, sidebar on desktop, dashboard button on
  mobile — bottom nav stays at 9): display name (editable, syncs to
  Supabase auth metadata + profile), email read-only (it is the login),
  course/XP/streak/member-since, "saved to your account" card listing
  exactly what syncs (course, planner, decks, quiz scores, wrong
  answers, criteria ticks, XP/streak) with live sync status + last
  synced time, change password, export my data (JSON download),
  delete my saved data (resets progress rows; the auth account itself
  remains — full deletion needs a server-side service-role step), and
  log out. Sessions persist on the device (refresh-token rotation)
  until log out. Email confirmation and password-recovery links are
  handled on boot: tokens are read from the URL hash, stripped from the
  URL, confirmation lands signed-in on the dashboard, and recovery
  shows a set-new-password screen. Demo mode says plainly that details
  are saved on this device only.
- AI Tutor: `/api/tutor` ask/mark/flashcards with the selected course +
  top subject-notes snippets as grounding context; subject-notes/demo
  fallback until the AI key is on.

**Code-ready, waiting on owner keys (see "Real backend" below):**
- Supabase Auth (sign up/in/out, session refresh, password reset,
  email-confirmation handling) + per-user data sync with RLS.
- Until the env vars exist, everything falls back to the localStorage
  demo exactly as before — staging keeps working pre-keys. Demo
  accounts are **not secure and not shared between devices**; once
  Supabase is switched on, demo sessions are signed out and students
  create real accounts (local demo progress uploads on first login
  only if that browser then signs in and has no remote state yet).
- YouTube → flashcards and Excel import are not built yet.

## Real backend (Supabase + AI) — owner steps

Code is done; only account/key steps remain. **Never paste secret keys
into chat or git.** The Supabase **anon/publishable** key is public by
design (row-level security protects the data); the **service_role**
key and the AI key are secrets and live only in dashboards.

1. **Create the Supabase project** at supabase.com (free tier is fine;
   pick a region near the UK, e.g. London/`eu-west-2`). Save the
   database password in a password manager — it is not needed by the site.
2. **Run the schema:** Dashboard → SQL Editor → paste all of
   `supabase/schema.sql` → Run. It creates `profiles` + `user_state`,
   enables RLS (own-row-only policies), a signup trigger that creates
   the profile/state rows, and a `leaderboard` view exposing only
   display name + XP to signed-in users. Safe to re-run.
3. **Auth URLs:** Dashboard → Authentication → URL Configuration:
   - Site URL: `https://revise-ai-4sc.pages.dev` (change to
     `https://reviseaii.co.uk` at domain move)
   - Redirect URLs: add `https://revise-ai-4sc.pages.dev/auth?mode=login`
     and, for later, `https://reviseaii.co.uk/auth?mode=login`
     (password-reset and confirmation emails land there).
4. **Email confirmation:** Authentication → Providers → Email.
   Recommendation: **keep "Confirm email" ON** for real students
   (stops fake signups); the UI already handles it ("Check your email
   to confirm your account, then log in."). Turn it off only for a
   quick private test, then back on. Note Supabase's built-in email
   sender is rate-limited and can land in spam — set up custom SMTP
   (e.g. Resend) before inviting real users.
5. **Cloudflare env vars:** Pages project `revise-ai` → Settings →
   Environment variables (Production), add:
   - `SUPABASE_URL` — Project URL from Supabase Settings → API
     (`https://<project-ref>.supabase.co`)
   - `SUPABASE_ANON_KEY` — the **anon / publishable** key from the
     same page (**not** service_role)
   - `AI_API_KEY` — AI provider key (secret, dashboard only).
     Production uses the Groq free tier (added 2026-12-20):
   - `AI_MODEL` — `openai/gpt-oss-120b` (code default `gpt-6-luna`)
   - `AI_BASE_URL` — `https://api.groq.com/openai/v1`
     (any OpenAI-compatible provider works)
6. **Redeploy** the Pages project (env vars apply on next deployment),
   then test: sign up → confirm email → log in → earn XP → log in on
   another browser and check XP/decks/course followed you; check the
   leaderboard shows real names; ask the tutor a subject question.

How it works: the browser fetches `/api/config` (public values only),
talks to Supabase Auth/PostgREST directly with the user's JWT, caches
state locally for offline use, and debounce-syncs profile + app-state
JSON to Postgres. The AI key never reaches the browser; `/api/tutor`
validates input sizes, grounds answers in subject-notes snippets the
frontend sends, times out at 25s, and soft-rate-limits per IP
(best-effort, in-memory). **Every AI call costs money:** set a hard
spend cap with the AI provider, and add a Cloudflare WAF rate-limiting
rule on `/api/tutor` (e.g. 20 requests / 10 min / IP) before
publicising. Watch Supabase free-tier limits (DB size, auth emails,
bandwidth) as users grow.

## Next steps

1. Owner: Supabase project + schema + Cloudflare env vars (above),
   then end-to-end test on staging.
2. Verify desktop and light-theme against the original.
3. Optional: test account on the original to match the inside app.
4. Legal pages (privacy/terms) — the original had none; needed before
   real student data (UK GDPR: minors' data, retention, deletion).
5. Domain move (only on approval): Cloudflare zone + nameservers,
   attach custom domains, update Supabase Site/Redirect URLs, verify,
   then retire the Netlify original.
