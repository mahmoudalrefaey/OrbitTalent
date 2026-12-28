# Deploying Orbit Talent

Everything runs on free plans with no payment card.

| Part | Where | Address |
| --- | --- | --- |
| Website | Cloudflare Pages, project `orbittalent` | <https://www.orbit-talent.com> (also <https://orbittalent.pages.dev>) |
| API | Railway Free, project `orbittalent`, service `api`, 1 replica in EU West | <https://api-production-791108b0.up.railway.app> |
| Database, sign-in, CV storage | Supabase Free, EU West (Ireland) | |
| Sign-up and password email | Brevo Free (300 a day) as Supabase's custom SMTP | |

The API image is built by [.github/workflows/backend.yml](../.github/workflows/backend.yml)
and published to `ghcr.io/mahmoudalrefaey/orbittalent-api`, tagged `main` and with the commit
SHA, on every push to `main`. To put a new image live, run `deploy/deploy.sh backend` once CI
is green.

## Everyday commands

You need the Railway CLI (`npm i -g @railway/cli`, then `railway login`), Wrangler
(`npm i -g wrangler`, then `wrangler login`), `uv` and `npm`. Run from the repository root.

```bash
deploy/deploy.sh backend          # run the newest API image (or: backend <commit-sha>)
deploy/deploy.sh frontend         # build the website and upload it
deploy/deploy.sh db               # after adding a migration: migrate, bucket, worker wake-ups
deploy/deploy.sh vars             # after changing deploy/railway.env (Railway then redeploys)
deploy/deploy.sh check            # API health, /docs hidden, CORS, website pages
```

Settings live in `deploy/railway.env`. Git ignores it; start from
[railway.env.example](railway.env.example). None of the commands print its values.

A release that adds a migration: push to `main`, wait for CI, then `db`, then `backend`, then
`frontend`, then `check`.

## How the parts connect

- **The website** calls the API at `VITE_API_URL` and Supabase with the publishable key. Both
  are baked in at build time, and the security headers in the build only allow those two
  addresses.
- **The API** accepts calls from the addresses in `CORS_ORIGINS`. When the website gets a new
  address, add it there and run `vars`.
- **Background work**: when a CV is queued, Supabase calls `/internal/worker` on the API with
  a signed request (pg_net). A pg_cron job (`orbittalent-worker`) checks every minute and calls
  again only while work is due. That lets Railway put the API to sleep when it's idle. `db`
  sets the address and the shared secret.
- **Supabase Auth** (dashboard, Authentication > URL Configuration): the Site URL is the
  website, and `<website>/auth/callback` is in the redirect list. Email goes through
  `smtp-relay.brevo.com:587` (Authentication > Emails > SMTP Settings).

## The domain

`orbit-talent.com`'s DNS and mailbox are at Business Identity. The website is served on
`www.orbit-talent.com` through a CNAME to `orbittalent.pages.dev.`. Business Identity starts
the zone with its own `www` A record (66.223.49.89), which has to be deleted before the CNAME
can be added ("Create DNS Record request failed" otherwise). The bare domain can't point at
Cloudflare Pages unless the whole DNS zone moves to Cloudflare, which would also mean moving
the mailbox records. Brevo is authenticated with a `brevo-code` TXT record and the
`brevo1`/`brevo2._domainkey` CNAMEs. The existing SPF and DMARC records were kept as they were.
Business Identity wants CNAME values with a trailing dot.

## Limits to know

- **Railway Free** gives $5 of usage a month. The API sleeps after a few idle minutes and wakes
  on the next request, so the first request after a quiet spell is slower. If the $5 runs out,
  the service stops until the next month.
- **Supabase Free** pauses a project after a week with no activity. Restore it from the
  dashboard.
- **Gemini's free tier** may use prompts for training. Switch to the paid tier before real
  candidates' CVs go through it.
