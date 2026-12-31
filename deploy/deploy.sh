#!/usr/bin/env bash
# Production: API on Railway, website on Cloudflare Pages, data in Supabase. All free plans.
#
#   deploy/deploy.sh backend [TAG]   run the newest published API image, or one commit SHA
#   deploy/deploy.sh frontend        build the website and upload it to Cloudflare Pages
#   deploy/deploy.sh db              migrate the database, load the list of temporary email
#                                    domains, ensure the CV bucket, point the database's
#                                    worker wake-ups at the API
#   deploy/deploy.sh vars            copy deploy/railway.env into the Railway service
#   deploy/deploy.sh check           health, CORS and website smoke checks
#
# Needs: Railway CLI (`railway login`), Wrangler (`wrangler login`), uv and npm. Values come
# from deploy/railway.env, which git ignores (see deploy/railway.env.example); no command
# here prints them. The API image is built and published by .github/workflows/backend.yml
# on every push to main.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
ENV_FILE=${ENV_FILE:-"$ROOT/deploy/railway.env"}

RAILWAY_PROJECT=${RAILWAY_PROJECT:-d6bb28f3-be69-4c1d-9254-03a364ecf776}
RAILWAY_SERVICE=${RAILWAY_SERVICE:-api}
RAILWAY_ENVIRONMENT=${RAILWAY_ENVIRONMENT:-production}
IMAGE_REPO=${IMAGE_REPO:-ghcr.io/mahmoudalrefaey/orbittalent-api}
API_URL=${API_URL:-https://api-production-791108b0.up.railway.app}
PAGES_PROJECT=${PAGES_PROJECT:-orbittalent}
SITE_URL=${SITE_URL:-https://www.orbit-talent.com}

load_env() {
  [[ -f "$ENV_FILE" ]] || { echo "Missing $ENV_FILE (copy deploy/railway.env.example)." >&2; exit 1; }
  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a
  local name
  for name in SUPABASE_URL SUPABASE_SECRET_KEY SUPABASE_PUBLISHABLE_KEY DATABASE_URL \
              GEMINI_API_KEY BREVO_API_KEY WORKER_SECRET CORS_ORIGINS; do
    [[ -n "${!name:-}" ]] || { echo "$name is empty in $ENV_FILE" >&2; exit 1; }
  done
  [[ "$CORS_ORIGINS" == \[* ]] || { echo "CORS_ORIGINS must be a JSON list in single quotes." >&2; exit 1; }
  [[ ${#WORKER_SECRET} -ge 32 ]] || { echo "WORKER_SECRET must be 32+ characters." >&2; exit 1; }
}

rw() {
  railway "$@" --project "$RAILWAY_PROJECT" --environment "$RAILWAY_ENVIRONMENT" --service "$RAILWAY_SERVICE"
}

cmd_backend() {
  if [[ -n "${1:-}" ]]; then
    rw service source connect --image "$IMAGE_REPO:$1"
  else
    rw redeploy --from-source --yes
  fi
  echo "Deploying; follow with: railway logs --service $RAILWAY_SERVICE"
}

cmd_frontend() {
  load_env
  (
    cd "$ROOT/frontend"
    # These two are always passed on, also when empty, so a local .env can't switch them on.
    VITE_API_URL="$API_URL" VITE_SUPABASE_URL="$SUPABASE_URL" \
      VITE_SUPABASE_PUBLISHABLE_KEY="$SUPABASE_PUBLISHABLE_KEY" \
      VITE_GOOGLE_CLIENT_ID="${GOOGLE_CLIENT_ID:-}" \
      VITE_TURNSTILE_SITE_KEY="${TURNSTILE_SITE_KEY:-}" npm run build
    wrangler pages deploy dist --project-name "$PAGES_PROJECT" --branch main --commit-dirty=true
  )
}

cmd_db() {
  load_env
  (
    cd "$ROOT/backend"
    uv run alembic upgrade head
    uv run python -m app.cli load-temp-mail
    uv run python -m app.cli setup-storage
    uv run python -m app.cli configure-worker --url "$API_URL/internal/worker"
  )
}

cmd_vars() {
  load_env
  # Values go to Railway as arguments; Railway answers with the variable names only.
  rw variable set \
    "ENVIRONMENT=production" \
    "SUPABASE_URL=$SUPABASE_URL" \
    "SUPABASE_SECRET_KEY=$SUPABASE_SECRET_KEY" \
    "DATABASE_URL=$DATABASE_URL" \
    "GEMINI_API_KEY=$GEMINI_API_KEY" \
    "BREVO_API_KEY=$BREVO_API_KEY" \
    "WORKER_SECRET=$WORKER_SECRET" \
    "CORS_ORIGINS=$CORS_ORIGINS"
}

cmd_check() {
  local fail=0 code
  code=$(curl -s -o /dev/null -w '%{http_code}' "$API_URL/api/health")
  echo "API health: $code"; [[ $code == 200 ]] || fail=1
  code=$(curl -s -o /dev/null -w '%{http_code}' "$API_URL/docs")
  echo "API /docs hidden: $code"; [[ $code == 404 ]] || fail=1
  if curl -s -D - -o /dev/null -X OPTIONS "$API_URL/api/me" -H "Origin: $SITE_URL" \
       -H "Access-Control-Request-Method: GET" | grep -qi "access-control-allow-origin: $SITE_URL"; then
    echo "CORS allows $SITE_URL: yes"
  else
    echo "CORS allows $SITE_URL: NO"; fail=1
  fi
  for path in / /signin /app/jobs; do
    code=$(curl -s -o /dev/null -w '%{http_code}' "$SITE_URL$path")
    echo "Website $path: $code"; [[ $code == 200 ]] || fail=1
  done
  # A missing file must be "not found" and not kept, or a visitor who comes by while a new
  # version goes out could be left with a broken page.
  local missing
  missing=$(curl -s -D - -o /dev/null "$SITE_URL/static/missing-$RANDOM.js" | tr -d '\r')
  if grep -q '^HTTP[^ ]* 404' <<<"$missing" && ! grep -qiE '^cache-control:.*(immutable|max-age=[1-9])' <<<"$missing"; then
    echo "Missing files answer 404 and aren't kept: yes"
  else
    echo "Missing files answer 404 and aren't kept: NO"; fail=1
  fi
  return $fail
}

case "${1:-}" in
  backend) shift; cmd_backend "$@" ;;
  frontend) cmd_frontend ;;
  db) cmd_db ;;
  vars) cmd_vars ;;
  check) cmd_check ;;
  *) sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac
