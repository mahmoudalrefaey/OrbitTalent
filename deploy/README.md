# Deploying Orbit Talent

Everything runs on free plans with no payment card.

| Part | Where | Address |
| --- | --- | --- |
| Website | Cloudflare Pages, project `orbittalent` | <https://www.orbit-talent.com> (also <https://orbittalent.pages.dev>) |
| API | Railway Free, project `orbittalent`, service `api`, 1 replica in EU West | <https://api-production-791108b0.up.railway.app> |
| Database, sign-in, CV storage | Supabase Free, EU West (Ireland) | |
| Sign-up and password email | Brevo Free (300 a day) as Supabase's custom SMTP | |
| Messages from "Write to us" | The same Brevo account, through its web API | |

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

If a release also corrects data that is already saved (such as `python -m app.cli repair-symbols
--apply`), do that before `frontend`. Otherwise people open the new pages and still see the old
data.

## How the parts connect

- **The website** calls the API at `VITE_API_URL` and Supabase with the publishable key. Both
  are baked in at build time, and the security headers in the build only allow those two
  addresses, plus Google's sign-in when it's switched on.
- **The API** accepts calls from the addresses in `CORS_ORIGINS`. When the website gets a new
  address, add it there and run `vars`.
- **Background work**: when a CV is queued, Supabase calls `/internal/worker` on the API with
  a signed request (pg_net). A pg_cron job (`orbittalent-worker`) checks every minute and calls
  again only while work is due. That lets Railway put the API to sleep when it's idle. `db`
  sets the address and the shared secret.
- **Supabase Auth** (dashboard, Authentication > URL Configuration): the Site URL is the
  website, and `<website>/auth/callback` is in the redirect list. Email goes through
  `smtp-relay.brevo.com:587` (Authentication > Emails > SMTP Settings).

## Sign in with Google

The website shows Google's own button and gives Google's signed answer to Supabase
(`signInWithIdToken`), so people see `orbit-talent.com` and not a `supabase.co` address. It's
off until `GOOGLE_CLIENT_ID` has a value.

1. Google Cloud, Google Auth Platform: a published app with the home page, the privacy page
   (`https://www.orbit-talent.com/privacy`) and the verified domain `orbit-talent.com`. Under
   Clients, a "Web application" client whose authorised JavaScript origins are
   `https://www.orbit-talent.com`, `http://localhost` and `http://localhost:5173`.
2. Supabase dashboard, Authentication > Sign In / Providers > Google: switch it on and paste
   the client ID and secret. Leave "Skip nonce checks" off.
3. Put the client ID in `deploy/railway.env` as `GOOGLE_CLIENT_ID` and run `frontend`.

To switch the button off, empty `GOOGLE_CLIENT_ID` and run `frontend` again.

## After publishing

For a minute or so, Cloudflare can serve a mix of the old and the new version, so a page can
ask for a file that isn't there. Built files are in `static/`, which has its own `404.html`, so
a missing one answers 404 and browsers don't keep it. The page then reloads itself once
(`index.html`), and says so if that didn't help. Keep app addresses out of `/static`, and don't
add a `404.html` at the top: that would stop the app's own pages from opening.
`deploy.sh check` tests this on the live site.

## One account per inbox

`mona+1@gmail.com` and `m.ona@gmail.com` reach the same inbox as `mona@gmail.com`, so they can't
open another account, and they wait 7 days after a deletion like the address itself. The rule
is `ot_private.email_key` in migration 0014. Two places use it:

- **Supabase, before it creates the user and sends the link.** Dashboard, Authentication >
  Hooks > Before User Created: a Postgres function, schema `ot_private`, function
  `before_user_created`. Run `db` first, because the function has to exist: while the hook
  points at a missing one, nobody can sign up. Before undoing migration 0014, switch it off.
- **The API**, when the account is first used. It needs no setting, but by then Supabase has
  sent the link.

To check it on the live site, sign up with your own address plus `+1`: the form should refuse
it and no email should arrive. If it's let through, look in the database log for
`orbittalent: sign-up check failed`; the check lets people in when it has a fault.

In the email provider's settings (Authentication > Sign In / Providers), the minimum password
length is 8, as on the website.

## Account emails

The cloud project's emails (dashboard, Authentication > Emails > Templates) are pasted from
`supabase/templates/`; the subjects are in `supabase/config.jsonc`. "Magic link" holds the code
that confirms deleting an account. It must show `{{ .Token }}`: without it people get a sign-in
link instead of a code and can't delete their account.

## Messages from "Write to us"

The API emails them to `hello@orbit-talent.com` through Brevo's web API, because Railway's free
plan blocks ordinary mail connections. Reply answers the person who wrote.

1. Brevo, SMTP & API > API keys: create a key. It's not the SMTP key Supabase uses. Leave
   "authorised IPs" off, because Railway's address changes.
2. Put it in `deploy/railway.env` as `BREVO_API_KEY` and run `vars`.
3. Send one message from `/contact` and check that it arrives, and not in spam.

They share the 300 emails a day with sign-up emails, so the API stops at 140 a day in total
(100 from people who are signed in, 40 from everyone else).

Brevo ends a key that hasn't been used for 90 days, so the API checks it every Monday without
sending anything. `db` sets up that schedule.

## The privacy page

`/privacy` (English) and `/privacy?lang=ar` (Arabic) say what the code does: who receives data,
what the AI sees, what deleting removes. Change both when any of that changes. If job seekers
have to agree again, also change `PRIVACY_VERSION` in `frontend/src/lib/privacy.ts`; that date
is saved with each agreement.

The page, like the rest of the site, doesn't name the companies we use: it says what each one
does and where it is. Google is named only for "Sign in with Google", which Google requires.
What the AI provider may do with the text has to stay. `Privacy.test.tsx` checks both. When a
company in the table at the top changes, check that its description on `/privacy` still fits.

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
- **Gemini's free tier** lets Google use prompts to improve its products and lets people at
  Google read them. The API takes private details out of CVs first (see "Private details never
  reach the AI" in [backend/README.md](../backend/README.md)), and `/privacy` says so. Google's
  terms still ask for the paid tier when people in the EEA, Switzerland or the UK use the app.
  After moving to it, update `/privacy`.
