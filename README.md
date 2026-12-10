# PrevPapers

Previous year papers, free mock tests and exam notifications for government exams in India.

- Static site built with Node.js. No server and no database, so hosting is free.
- Plain CSS and a little JavaScript. Search uses Fuse.js in the browser.
- Content is JSON and Markdown files in `content/`, edited through an admin page at `/admin` (Decap CMS).
- Deploys to Cloudflare as a Worker with static assets (free).

For the person who manages the site every day, read **README-ADMIN.md**. This file is for whoever sets it up.

## Folder map

```
content/              Everything the manager edits
  exams/ papers/ notifications/ mock-tests/ pages/   one file per item
  settings.json       Site name, address, AdSense IDs, home page picks
src/
  css/style.css       All styling (light and dark theme)
  js/                 app.js (theme, consent), search.js, mocktest.js
  admin/              Admin page and its config.yml
build.js              Turns content/ into the website in dist/
lib/content.js        Reads and checks content files
scripts/              serve.js, smoke-test.js, import-csv.js, check-links.js, fetch-notifications.js
worker/index.js       Admin login (GitHub sign-in) and nothing else; runs on Cloudflare
wrangler.toml         Cloudflare settings: serve /dist, run worker/index.js for /oauth/*
config/sources.json   Official sources checked daily for new notices
templates/            Example CSV files for bulk import
.github/workflows/    Daily notices, weekly link check, build check
public/_headers       Security and caching headers
```

## Run it on your computer

You need Node.js 20 or newer.

```bash
npm install
npm run build        # writes the website to dist/
npm run dev          # opens http://localhost:8788
npm run validate     # build, then check pages, links and structured data
```

Use `PORT=3000 npm run dev` for another port. The admin page needs GitHub sign-in, so it only works once the site is live (see step 4 below).

## Put it online (Cloudflare Workers)

You need a free GitHub account and a free Cloudflare account.

### 1. Put the code on GitHub
Create a new repository, then upload this folder to it (or push it with git). Keep the main branch named `main`.

### 2. Create the Worker project
In Cloudflare: **Workers & Pages > Create application > From Git repository > Continue with GitHub**, allow access and choose your repository. On the setup screen:

| Setting | Value |
| --- | --- |
| Project name | `prevpapers` (must match `name` in `wrangler.toml`; if you pick another name, change it there too) |
| Production branch | `main` |
| Build command | `npm run build` |
| Deploy command | leave the default, `npx wrangler deploy` |
| Build variable | `NODE_VERSION` = `22` (under Build > Variables and secrets) |

Click **Deploy** and wait about two minutes. Your address looks like `https://prevpapers.YOUR-ACCOUNT.workers.dev`. The site itself is the finished `dist` folder, and `worker/index.js` only runs for the admin login.

> Why a Worker and not Pages? Cloudflare now offers Workers for new Git projects. The site is the same either way. If you ever use a Pages project instead, move `worker/index.js` into two Pages Functions files (`functions/oauth/auth.js` and `functions/oauth/callback.js`).

### 3. Set your site details
Edit these before you share the site:

1. `content/settings.json` (or Admin > Site settings): set `siteUrl` to your final address, `contactEmail`, and turn off `showSampleNotice` once the sample content is replaced.
2. `src/admin/config.yml`: replace `YOUR-GITHUB-USERNAME/prevpapers` with your repository, and every `YOUR-SITE.pages.dev` value with your address.
3. Custom domain: Cloudflare > your Worker > Settings > Domains & Routes > Add > Custom domain. Then use that address in the places above, and in your GitHub OAuth app.

### 4. Turn on the admin login
The admin signs in with GitHub. Create a GitHub OAuth app once:

1. GitHub > Settings > Developer settings > OAuth Apps > New OAuth App.
2. Homepage URL: your site address. Authorization callback URL: `https://YOUR-SITE/oauth/callback`.
3. Copy the Client ID and create a Client secret.
4. In Cloudflare: your Worker > Settings > Variables and secrets (the runtime ones, not the build ones), add:

| Name | Value |
| --- | --- |
| `GITHUB_CLIENT_ID` | the Client ID |
| `GITHUB_CLIENT_SECRET` | the Client secret (mark as secret) |
| `ALLOWED_GITHUB_USERS` | optional: GitHub usernames allowed in, separated by commas |

5. Deploy once more (Deployments or Builds tab, or push any small change). Open `https://YOUR-SITE/admin/` and sign in.

Give the manager a GitHub account and add them under the repository's **Settings > Collaborators** with write access. Those people, and only those people, can publish.

> The admin page loads Decap CMS from `unpkg.com`. To remove that dependency, install `decap-cms` with npm and copy its `decap-cms.js` into `src/admin/`, then point `index.html` at it.

### 5. Advertising (Google AdSense)

1. Apply for AdSense with your live address once you have real exams, papers and original text on the pages. Apply after you remove sample content.
2. After approval, put the publisher ID (like `ca-pub-1234567890123456`) in `adsensePublisherId` in the admin settings.
3. Either create ad units and paste their IDs into **AdSense ad unit IDs**, or turn on **Auto ads** in the AdSense dashboard and leave the unit IDs empty.
4. Ads load only after a visitor taps Accept on the cookie banner.

Ad positions: search results, exam page (above and below the papers table), mock test start page and mock test result page. There is no ad page before navigation, and none in the home page header, on purpose: forced redirects and accidental-click layouts break AdSense policy and can get the account closed.

### 6. Tell Google about the site
1. Add the site in Google Search Console and verify it.
2. Submit `https://YOUR-SITE/sitemap.xml`.

## Automation

| Workflow | When | What it does |
| --- | --- | --- |
| Daily notification check | Every day, 07:00 India time | Reads the sources in `config/sources.json` and opens a pull request with **draft** notifications. Never publishes. |
| Weekly link check | Mondays | Checks every paper and notice link and opens a "Broken links report" issue if any fail. |
| Build check | Every pull request | Runs `npm run validate` so a mistake in the content is caught before it goes live. |

To use the daily check, open `config/sources.json`, fill in the real address of an official notices page or RSS feed, and set `"enabled": true`. Test it first with `npm run fetch-notifications -- --dry`, or run it from the GitHub **Actions** tab with **Run workflow**. To review what it finds: merge the pull request (drafts stay hidden from visitors), then open each draft in the admin, check it against the official notice and set Status to `published`, or delete it.

In the repository settings, allow Actions to create pull requests: **Settings > Actions > General > Workflow permissions > Allow GitHub Actions to create and approve pull requests**.

## Bulk import from a spreadsheet

Save a spreadsheet as CSV, then:

```bash
npm run import:papers -- templates/papers.csv
npm run import:questions -- my-test-name questions.csv --title "SSC CGL practice test 1" --exam ssc-cgl-previous-year-papers --minutes 60 --marks 100 --negative 0.25
```

Imported mock tests are saved as drafts. Examples are in `templates/`. Details are in README-ADMIN.md.

## How the numbers are computed

The paper count and year range on every exam card come from the files in `content/papers/`. Add a paper and the count updates on the next build. Nothing is typed twice.

## Content rules

- Link to the official source for every paper and notice. Do not upload copies of copyrighted papers.
- Write exam details in your own words.
- Mock test questions must be original, or written with permission. Do not copy them from books or coaching sites.

## What is left for later

These are not built yet, on purpose, to keep running cost and upkeep near zero:

1. **User accounts.** The Log in and Sign up buttons show a "coming soon" message. When ready, add Google sign-in with Firebase Auth or Supabase to save scores across devices.
2. **Email and Telegram alerts** for new notifications. A Telegram channel is the cheapest start: post each new notification there. Later, send an email digest from a free tier of Brevo or similar.
3. **A larger question bank.** Add questions through the CSV import. When there are thousands, move them to a database.
4. **Analytics.** Cloudflare Web Analytics is free and needs no cookies.
5. **Hindi and other languages** for the interface.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| Build fails with "Could not read content/..." | A JSON file has a typo. The message names the file. |
| A paper or test is missing from the site | Run `npm run build` and read the warnings at the top. They name the file and the problem. |
| Admin shows "Admin login is not set up yet" | Add `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` in Cloudflare and redeploy. |
| Admin sign-in window closes without signing in | The callback URL in the GitHub OAuth app must match `https://YOUR-SITE/oauth/callback` exactly. |
| Ads do not show | The visitor must accept cookies, the AdSense account must be approved, and the publisher ID must be saved in settings. |
