// Starts the GitHub login for the admin page (/admin).
// Runs as a Cloudflare Pages Function at /oauth/auth. Needs these settings in
// Cloudflare (Pages project > Settings > Variables and secrets):
//   GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET
export async function onRequestGet({ request, env }) {
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
    return new Response('Admin login is not set up yet. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in Cloudflare.', { status: 500 });
  }
  const url = new URL(request.url);
  const state = crypto.randomUUID();

  const target = new URL('https://github.com/login/oauth/authorize');
  target.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
  target.searchParams.set('redirect_uri', url.origin + '/oauth/callback');
  target.searchParams.set('scope', url.searchParams.get('scope') || 'repo,user');
  target.searchParams.set('state', state);

  return new Response(null, {
    status: 302,
    headers: {
      Location: target.toString(),
      'Set-Cookie': 'pp_oauth_state=' + state + '; HttpOnly; Secure; Path=/oauth; Max-Age=600; SameSite=Lax',
    },
  });
}
