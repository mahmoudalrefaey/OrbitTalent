# OrbitTalent web app

React 18 + Vite + TanStack Query + Tailwind. It talks to the FastAPI backend in `../backend` and
uses Supabase only for sign-in (supabase-js). All data goes through the API.

## Local development

Start local Supabase and the API first (see `../backend/README.md`), then:

```sh
cd frontend
cp .env.example .env.local   # paste the publishable key from `npx supabase status`
npm install
npm run dev                  # http://localhost:5173
```

| Variable | What it is |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase project URL. Local: `http://127.0.0.1:54321`. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | The browser-safe publishable key. Never put the secret key here. |
| `VITE_API_URL` | API origin, such as `https://api.example.com`. Leave it empty in dev: Vite proxies `/api` to `localhost:8000`. |

`.env.local` is gitignored.

## Accounts and routing

- Sign-up asks "I'm hiring" or "I'm job hunting" (`/signup?as=candidate` preselects the second).
  The choice goes to Supabase as sign-up metadata, and the API stores it as the account type.
- Supabase sends a confirmation email whose link lands on `/auth/callback`. Locally the email
  arrives in Mailpit at http://127.0.0.1:54324.
- Hiring teams use `/app/*`, with `/onboarding` for their first role. Job seekers use `/me/*`.
  Each area is guarded by `RequireAuth` and sends the other account type to its own home. An
  account without a type goes to `/welcome` to pick one.
- Each API call sends the Supabase access token as a Bearer token (`src/api/client.ts`). A 401
  signs the person out and sends them to `/signin`.

## Job seeker pages (`src/pages/coach/`)

My CVs, New assessment, Assessments, Assessment result and the Tailor editor. The editor shows
page images with each proposed change highlighted, lets the person accept, reject or reword each
one, and exports a PDF (and a DOCX, for Word sources) without the highlights.

## API types

The API's response and request types are generated, not written by hand. The backend owns the
contract in `backend/openapi.json`; `src/api/schema.d.ts` is generated from it, and
`src/api/client.ts` names those types (`Candidate`, `Job` and so on).

After changing a backend schema:

```sh
cd backend && uv run python -m app.cli export-openapi
cd frontend && npm run gen:api && npx tsc --noEmit
```

A backend test fails if `openapi.json` is stale, and frontend CI runs `npm run check:api`, which
fails if `schema.d.ts` doesn't match it. Don't edit `schema.d.ts` by hand.

## Checks

```sh
npx tsc --noEmit
npm run build
```

Signed-in pages are loaded on demand (`React.lazy`), and the larger libraries are split into their
own chunks (`vite.config.ts`).
