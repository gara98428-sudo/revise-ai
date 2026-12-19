// Cloudflare Pages Function: GET /api/config
// Returns public frontend config from environment variables:
//   SUPABASE_URL       e.g. https://<project-ref>.supabase.co
//   SUPABASE_ANON_KEY  the anon/publishable key (public by design;
//                      row-level security protects the data)
//   AI_API_KEY         never returned — only whether it is set
// Without Supabase env vars this returns nulls and the front end keeps
// using its localStorage demo. NEVER put the service_role key here.

export function onRequestGet({ env }) {
  const url = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  const anon = String(env.SUPABASE_ANON_KEY || '');
  const valid = /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) && anon.length >= 20;
  return new Response(JSON.stringify({
    supabaseUrl: valid ? url : null,
    supabaseAnonKey: valid ? anon : null,
    aiConfigured: !!env.AI_API_KEY
  }), {
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store'
    }
  });
}
