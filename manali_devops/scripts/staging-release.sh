#!/usr/bin/env bash
# One-command staging release from a laptop, without going through main/CD. Owner: Manali.
#   make staging-release                 # preflight, deploy HEAD, wait for /api/health, run demo_check
#   make staging-release INGEST=1        # ... and upload the sample corpus afterwards
#   SKIP_DEPLOY=1 make staging-release   # only verify what is already running
# Never prints secret values; it only checks that the OpenAI key is no longer the placeholder.
set -euo pipefail
# .env sets AWS_ENDPOINT_URL to LocalStack for the local stack; never let it redirect a real release.
unset AWS_ENDPOINT_URL AWS_ENDPOINT_URL_S3 AWS_ENDPOINT_URL_SQS
# ...and its dummy LocalStack keys would override a real `aws login` session.
if [ "${AWS_ACCESS_KEY_ID:-}" = test ]; then unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN; fi

ENVIRONMENT="${1:-${TF_ENV:-staging}}"
TAG="${2:-${TAG:-$(git rev-parse HEAD)}}"
REGION="${AWS_REGION:-us-west-2}"
PROJECT="${PROJECT:-ekm}"
PY="${PY:-.venv/bin/python}"
SECRET_ID="${PROJECT}/${ENVIRONMENT}/openai-api-key"

step() { printf '\n==> %s\n' "$*"; }
die()  { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

step "Preflight"
aws sts get-caller-identity --query Arn --output text >/dev/null 2>&1 \
  || die "no valid AWS session. Run 'aws login' (or set AWS_PROFILE) and retry."
[ -x "$PY" ] || die "$PY not found. Run 'make corpus' once to create .venv."

key_state="$(aws secretsmanager get-secret-value --region "$REGION" --secret-id "$SECRET_ID" \
  --query SecretString --output text 2>/dev/null \
  | python3 -c 'import sys; v=sys.stdin.read().strip(); print("missing" if not v else "placeholder" if v=="REPLACE_ME" else "set")' \
  || echo unreadable)"
case "$key_state" in
  set) echo "OpenAI key in $SECRET_ID: set" ;;
  placeholder|missing) die "$SECRET_ID is still the placeholder. Put the real key first:
  aws secretsmanager put-secret-value --region $REGION --secret-id $SECRET_ID --secret-string '<key>'" ;;
  *) die "cannot read $SECRET_ID (permissions or wrong region?)" ;;
esac

URL="${STAGING_URL:-}"
if [ -z "$URL" ]; then
  dns="$(aws elbv2 describe-load-balancers --region "$REGION" --names "${PROJECT}-${ENVIRONMENT}" \
    --query 'LoadBalancers[0].DNSName' --output text 2>/dev/null || true)"
  [ -n "$dns" ] && [ "$dns" != "None" ] || die "cannot find ALB ${PROJECT}-${ENVIRONMENT}; set STAGING_URL"
  URL="http://${dns}"
fi
echo "Staging URL: $URL"
echo "Image tag:   $TAG"

if [ "${SKIP_DEPLOY:-0}" != 1 ]; then
  step "Build, push and deploy (make deploy)"
  make deploy TF_ENV="$ENVIRONMENT" TAG="$TAG"
fi

step "Wait for the stack behind the ALB"
for i in $(seq 1 60); do
  web="$(curl -s -o /dev/null -w '%{http_code}' -m 5 "$URL/api/health" || true)"
  api="$(curl -s -o /dev/null -w '%{http_code}' -m 5 "$URL/api/v1/documents" || true)"
  echo "  try $i: web /api/health=$web, /api/v1/documents without token=$api"
  # 401 without a token proves the new core-api (PR #48) is serving.
  [ "$web" = 200 ] && [ "$api" = 401 ] && break
  [ "$i" = 60 ] && die "stack not ready after 10 minutes (expected 200 and 401)"
  sleep 10
done

if [ "${INGEST:-0}" = 1 ]; then
  step "Upload the sample corpus"
  "$PY" resources/scripts/ingest_corpus.py --api "$URL"
fi

step "End-to-end demo check"
"$PY" manali_devops/tests/smoke/demo_check.py --api "$URL"
