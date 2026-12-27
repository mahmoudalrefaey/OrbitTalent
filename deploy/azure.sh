#!/usr/bin/env bash
# The API on Azure Container Apps (Consumption plan, scales to zero).
#
#   deploy/azure.sh setup          one time: resource group, environment and the app
#   deploy/azure.sh secrets        push the values in deploy/azure.env to the app
#   deploy/azure.sh deploy [TAG]   run a published image (default: main); TAG is a commit SHA
#   deploy/azure.sh url            print the app's public address
#
# Needs the Azure CLI, signed in (`az login`). Secrets come from deploy/azure.env, which git
# ignores (see deploy/azure.env.example); they are never passed through this script's output.
# The image is built and published by .github/workflows/backend.yml on every push to main.
set -euo pipefail

RG=${RG:-orbittalent}
LOCATION=${LOCATION:-germanywestcentral}
ENV_NAME=${ENV_NAME:-orbittalent-env}
APP=${APP:-orbittalent-api}
IMAGE_REPO=${IMAGE_REPO:-ghcr.io/mahmoudalrefaey/orbittalent-api}
ENV_FILE=${ENV_FILE:-"$(dirname "$0")/azure.env"}

# 0.5 vCPU and 1 GiB per replica; at most 2 replicas, none while idle. The monthly free grant
# (180,000 vCPU-s, 360,000 GiB-s) is about 100 hours of one active replica at this size.
CPU=0.5
MEMORY=1.0Gi

# Secret name in the app -> environment variable the API reads.
SECRETS=(
  "database-url:DATABASE_URL"
  "supabase-secret-key:SUPABASE_SECRET_KEY"
  "gemini-api-key:GEMINI_API_KEY"
  "worker-secret:WORKER_SECRET"
)

load_env() {
  [[ -f "$ENV_FILE" ]] || { echo "Missing $ENV_FILE (copy deploy/azure.env.example)." >&2; exit 1; }
  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a
  local name
  for name in SUPABASE_URL CORS_ORIGINS DATABASE_URL SUPABASE_SECRET_KEY GEMINI_API_KEY WORKER_SECRET; do
    [[ -n "${!name:-}" ]] || { echo "$name is empty in $ENV_FILE." >&2; exit 1; }
  done
  (( ${#WORKER_SECRET} >= 32 )) || { echo "WORKER_SECRET must be 32+ characters." >&2; exit 1; }
  [[ "$CORS_ORIGINS" == '["'*'"]' ]] ||
    { echo "CORS_ORIGINS must be a JSON list in single quotes, see the example." >&2; exit 1; }
}

secret_args() {
  local pair secret var
  for pair in "${SECRETS[@]}"; do
    secret=${pair%%:*} var=${pair##*:}
    printf '%s=%s\n' "$secret" "${!var}"
  done
}

env_args() {
  printf '%s\n' \
    "ENVIRONMENT=production" \
    "LOG_LEVEL=INFO" \
    "SUPABASE_URL=$SUPABASE_URL" \
    "CORS_ORIGINS=$CORS_ORIGINS"
  local pair
  for pair in "${SECRETS[@]}"; do
    printf '%s=secretref:%s\n' "${pair##*:}" "${pair%%:*}"
  done
}

case "${1:-}" in
  setup)
    load_env
    az extension add --name containerapp --upgrade --only-show-errors
    az provider register --namespace Microsoft.App --wait
    az provider register --namespace Microsoft.OperationalInsights --wait
    az group create --name "$RG" --location "$LOCATION" --only-show-errors -o none
    az containerapp env create --name "$ENV_NAME" --resource-group "$RG" \
      --location "$LOCATION" --only-show-errors -o none
    mapfile -t secrets < <(secret_args)
    mapfile -t envs < <(env_args)
    az containerapp create --name "$APP" --resource-group "$RG" --environment "$ENV_NAME" \
      --image "$IMAGE_REPO:main" --ingress external --target-port 8080 \
      --cpu "$CPU" --memory "$MEMORY" --min-replicas 0 --max-replicas 2 \
      --secrets "${secrets[@]}" --env-vars "${envs[@]}" \
      --only-show-errors -o none
    "$0" url
    ;;
  secrets)
    load_env
    mapfile -t secrets < <(secret_args)
    mapfile -t envs < <(env_args)
    az containerapp secret set --name "$APP" --resource-group "$RG" \
      --secrets "${secrets[@]}" --only-show-errors -o none
    # A new revision picks up the changed values.
    az containerapp update --name "$APP" --resource-group "$RG" \
      --set-env-vars "${envs[@]}" --only-show-errors -o none
    echo "Secrets updated."
    ;;
  deploy)
    tag=${2:-main}
    az containerapp update --name "$APP" --resource-group "$RG" \
      --image "$IMAGE_REPO:$tag" --only-show-errors -o none
    echo "Running $IMAGE_REPO:$tag"
    ;;
  url)
    printf 'https://%s\n' "$(az containerapp show --name "$APP" --resource-group "$RG" \
      --query properties.configuration.ingress.fqdn -o tsv)"
    ;;
  *)
    sed -n '2,12p' "$0"
    exit 2
    ;;
esac
