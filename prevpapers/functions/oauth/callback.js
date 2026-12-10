// Finishes the GitHub login for the admin page (/admin).
// Runs as a Cloudflare Pages Function at /oauth/callback.
//
// Optional setting: ALLOWED_GITHUB_USERS = comma-separated GitHub usernames.
// If it is set, only those people can open the admin, even if they have access
// to the repository. Leave it empty to allow everyone who can edit the repository.

function page(message, ok) {
  const payload = ok
    ? 'authorization:github:success:' + JSON.stringify(message)
    : 'authorization:github:error:' + JSON.stringify(message);
  const html =
    '<!doctype html><html><body><p>' + (ok ? 'Signing you in...' : 'Sign in failed. You can close this window.') + '</p><script>' +
    '(function(){var msg=' + JSON.stringify(payload) + ';' +
    'function receive(e){window.opener.postMessage(msg,e.origin);window.removeEventListener("message",receive,false);window.close();}' +
    'window.addEventListener("message",receive,false);' +
    'window.opener.postMessage("authorizing:github","*");})();' +
    '</script></body></html>';
  return new Response(html, {
    status: ok ? 200 : 403,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': 'pp_oauth_state=; Path=/oauth; Max-Age=0' },
  });
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const cookie = (request.headers.get('Cookie') || '').match(/pp_oauth_state=([^;]+)/);

  if (!code || !state || !cookie || cookie[1] !== state) {
    return page({ message: 'The sign-in link expired. Close this window and try again.' }, false);
  }

  const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'prevpapers-admin' },
    body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code }),
  });
  const data = await tokenRes.json();
  if (!data.access_token) {
    return page({ message: data.error_description || 'GitHub did not return a token.' }, false);
  }

  if (env.ALLOWED_GITHUB_USERS) {
    const who = await fetch('https://api.github.com/user', {
      headers: { Authorization: 'Bearer ' + data.access_token, 'User-Agent': 'prevpapers-admin', Accept: 'application/vnd.github+json' },
    });
    const user = who.ok ? await who.json() : null;
    const allowed = env.ALLOWED_GITHUB_USERS.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (!user || !allowed.includes(String(user.login).toLowerCase())) {
      return page({ message: 'This GitHub account is not allowed to use the admin.' }, false);
    }
  }

  return page({ token: data.access_token, provider: 'github' }, true);
}
