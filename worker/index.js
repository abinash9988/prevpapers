// PrevPapers on Cloudflare Workers.
//
// The website itself is plain files in /dist, served by Cloudflare as "static assets".
// This script only runs for the admin login (/oauth/auth and /oauth/callback);
// every other address is served straight from /dist (see wrangler.toml).
//
// Settings (Cloudflare > your Worker > Settings > Variables and secrets):
//   GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET   needed for the admin login
//   ALLOWED_GITHUB_USERS                     optional, GitHub usernames separated by commas.
//                                            If set, only these people can open the admin.

const COOKIE = 'pp_oauth_state';

function popupPage(message, ok) {
  const payload = ok
    ? 'authorization:github:success:' + JSON.stringify(message)
    : 'authorization:github:error:' + JSON.stringify(message);
  const html =
    '<!doctype html><html><body><p>' + (ok ? 'Signing you in...' : 'Sign in failed. You can close this window.') + '</p><script>' +
    '(function(){var msg=' + JSON.stringify(payload).replace(/</g, '\\u003c') + ';' +
    'function receive(e){window.opener.postMessage(msg,e.origin);window.removeEventListener("message",receive,false);window.close();}' +
    'window.addEventListener("message",receive,false);' +
    'window.opener.postMessage("authorizing:github","*");})();' +
    '</script></body></html>';
  return new Response(html, {
    status: ok ? 200 : 403,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Set-Cookie': COOKIE + '=; Path=/oauth; Max-Age=0',
    },
  });
}

// Step 1: send the person to GitHub to sign in.
function startLogin(request, env, url) {
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
    return new Response('Admin login is not set up yet. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in Cloudflare.', {
      status: 500,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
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
      'Cache-Control': 'no-store',
      'Set-Cookie': COOKIE + '=' + state + '; HttpOnly; Secure; Path=/oauth; Max-Age=600; SameSite=Lax',
    },
  });
}

// Step 2: GitHub sends the person back here with a code. Swap it for a token.
async function finishLogin(request, env, url) {
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const cookie = (request.headers.get('Cookie') || '').match(new RegExp(COOKIE + '=([^;]+)'));

  if (!code || !state || !cookie || cookie[1] !== state) {
    return popupPage({ message: 'The sign-in link expired. Close this window and try again.' }, false);
  }

  const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'prevpapers-admin' },
    body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code }),
  });
  const data = await tokenRes.json();
  if (!data.access_token) {
    return popupPage({ message: data.error_description || 'GitHub did not return a token.' }, false);
  }

  if (env.ALLOWED_GITHUB_USERS) {
    const who = await fetch('https://api.github.com/user', {
      headers: { Authorization: 'Bearer ' + data.access_token, 'User-Agent': 'prevpapers-admin', Accept: 'application/vnd.github+json' },
    });
    const user = who.ok ? await who.json() : null;
    const allowed = env.ALLOWED_GITHUB_USERS.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (!user || !allowed.includes(String(user.login).toLowerCase())) {
      return popupPage({ message: 'This GitHub account is not allowed to use the admin.' }, false);
    }
  }

  return popupPage({ token: data.access_token, provider: 'github' }, true);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/oauth/auth' || url.pathname === '/oauth/callback') {
      if (request.method !== 'GET') return new Response('Method not allowed', { status: 405 });
      return url.pathname === '/oauth/auth' ? startLogin(request, env, url) : finishLogin(request, env, url);
    }

    // Everything else is a normal page, image or file from /dist.
    return env.ASSETS.fetch(request);
  },
};
