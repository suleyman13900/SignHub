#!/usr/bin/env bash
# Report a stage update to the SignHub broker using the runner's OIDC identity.
set -euo pipefail
stage="${1:?stage required}"
progress="${2:?progress required}"
TOKEN_JSON=$(curl -fsS --retry 5 --retry-delay 5 --retry-max-time 120 --retry-connrefused -H "Authorization: bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" "$ACTIONS_ID_TOKEN_REQUEST_URL&audience=signhub-worker")
OIDC=$(python3 -c 'import json,sys; print(json.load(sys.stdin)["value"])' <<< "$TOKEN_JSON")
echo "::add-mask::$OIDC"
curl -fsS --retry 5 --retry-delay 5 --retry-max-time 120 --retry-connrefused -X POST "$BROKER_URL/internal/progress" \
  -H "Authorization: Bearer $OIDC" -H "Content-Type: application/json" \
  --data "$(jq -n --arg id "$JOB_ID" --arg stage "$stage" --argjson p "$progress" '{job_id:$id,stage:$stage,progress:$p}')"
