#!/usr/bin/env bash
set -Eeuo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$repo_root"

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker CLI is required for the container smoke check." >&2
  exit 1
fi

docker info --format '{{.ServerVersion}}' >/dev/null

suffix="$(date +%s)-$$"
viewer_image="whistleprint-cards-viewer:smoke-$suffix"
public_viewer_image="whistleprint-cards-viewer-public:smoke-$suffix"
api_image="whistleprint-cards-api:smoke-$suffix"
network_name="whistleprint-cards-smoke-$suffix"
volume_name="whistleprint-cards-data-smoke-$suffix"
api_name="whistleprint-cards-api-smoke-$suffix"
viewer_name="whistleprint-cards-viewer-smoke-$suffix"

viewer_image_built=0
public_viewer_image_built=0
api_image_built=0
network_created=0
volume_created=0
api_created=0
viewer_created=0

cleanup() {
  local exit_status=$?
  local cleanup_failed=0
  trap - EXIT INT TERM

  if [ "$viewer_created" -eq 1 ]; then
    docker rm -f "$viewer_name" >/dev/null || cleanup_failed=1
  fi
  if [ "$api_created" -eq 1 ]; then
    docker rm -f "$api_name" >/dev/null || cleanup_failed=1
  fi
  if [ "$volume_created" -eq 1 ]; then
    docker volume rm "$volume_name" >/dev/null || cleanup_failed=1
  fi
  if [ "$network_created" -eq 1 ]; then
    docker network rm "$network_name" >/dev/null || cleanup_failed=1
  fi
  if [ "$viewer_image_built" -eq 1 ]; then
    docker image rm "$viewer_image" >/dev/null || cleanup_failed=1
  fi
  if [ "$public_viewer_image_built" -eq 1 ]; then
    docker image rm "$public_viewer_image" >/dev/null || cleanup_failed=1
  fi
  if [ "$api_image_built" -eq 1 ]; then
    docker image rm "$api_image" >/dev/null || cleanup_failed=1
  fi

  if [ "$cleanup_failed" -ne 0 ]; then
    printf 'Smoke cleanup failed; inspect resources with suffix %s.\n' "$suffix" >&2
    if [ "$exit_status" -eq 0 ]; then exit_status=1; fi
  fi
  exit "$exit_status"
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

start_api() {
  local mode="$1"
  local -a environment=(
    --env TELEGRAM_BOT_TOKEN=smoke-only-not-a-real-token
    --env "CARDS_CARD_ACCESS_MODE=$mode"
    --env TELEGRAM_OWNER_ID=123456789
    --env TELEGRAM_INIT_DATA_MAX_AGE_SECONDS=300
    --env 'CARDS_TELEGRAM_SHARE_URL_TEMPLATE=https://t.me/SmokeBot/card?startapp={cardId}'
  )
  if [ "$mode" = "restricted" ]; then
    environment+=(--env TELEGRAM_GROUP_ID=-1001234567890)
  fi

  docker run --detach \
    --name "$api_name" \
    --network "$network_name" \
    --network-alias cards-api \
    --mount "type=volume,source=$volume_name,target=/var/lib/whistleprint-cards" \
    "${environment[@]}" \
    "$api_image" >/dev/null
  api_created=1
}

wait_for_api() {
  local mode="$1"
  local attempt=0
  while [ "$attempt" -lt 30 ]; do
    if docker exec --env "SMOKE_ACCESS_MODE=$mode" "$api_name" node --input-type=module -e '
      const path = process.env.SMOKE_ACCESS_MODE === "public"
        ? "/published/pl_2026_27_mw15.json"
        : "/api/cards/pl_2026_27_mw15";
      const response = await fetch(new URL(path, "http://127.0.0.1:3000"));
      const expected = process.env.SMOKE_ACCESS_MODE === "public" ? 404 : 401;
      process.exit(response.status === expected ? 0 : 1);
    ' >/dev/null 2>&1; then
      return
    fi
    attempt=$((attempt + 1))
    sleep 1
  done
  docker logs "$api_name" >&2
  fail "Timed out waiting for the API container."
}

write_test_draft() {
  docker exec "$api_name" node --experimental-strip-types --input-type=module -e '
    import { createFileEditionStore } from "./server/editorial-store.ts";

    const snapshot = {
      schemaVersion: 1,
      cardId: "pl_2026_27_mw15",
      revision: 1,
      competition: "Premier League",
      season: "2026/27",
      matchweek: 15,
      title: "Container smoke card",
      summary: "Non-production smoke check only.",
      metric: "hit_rate",
      scorePrecision: "underlying_rate",
      rankings: [],
      unranked: [],
    };

    const store = createFileEditionStore(process.env.CARDS_DATA_DIR);
    store.writeDraft({
      version: 1,
      expectedRevision: 0,
      previewId: null,
      snapshot,
    });
  '
}

verify_test_draft() {
  docker exec "$api_name" node --experimental-strip-types --input-type=module -e '
    import { createFileEditionStore } from "./server/editorial-store.ts";

    const draft = createFileEditionStore(process.env.CARDS_DATA_DIR)
      .readDraft("pl_2026_27_mw15");
    if (draft?.snapshot.title !== "Container smoke card") {
      throw new Error("The smoke draft did not survive API replacement.");
    }
    console.log("Persistent draft survived API container replacement.");
  '
}

approve_test_card() {
  docker exec "$api_name" node --experimental-strip-types --input-type=module -e '
    import { createFileEditionStore } from "./server/editorial-store.ts";
    import { EditorialApprovalWorkflow } from "./tools/editorial-approval.ts";

    const cardId = "pl_2026_27_mw15";
    const workflow = new EditorialApprovalWorkflow(
      createFileEditionStore(process.env.CARDS_DATA_DIR),
      "https://t.me/SmokeBot/card?startapp={cardId}",
    );
    const preview = workflow.createPreview(cardId);
    const approved = workflow.approve(cardId, preview.previewId);
    workflow.stageDraft({
      ...approved.snapshot,
      title: "Private pending draft",
      summary: "This draft must not be readable.",
    });
    console.log("Approved the smoke card and retained a newer private draft.");
  '
}

check_routes() {
  docker exec \
    --env "SMOKE_VIEWER_HOST=$viewer_name" \
    --env "SMOKE_ACCESS_MODE=$1" \
    "$api_name" node --input-type=module -e '
    const cases = process.env.SMOKE_ACCESS_MODE === "public"
      ? [
          ["/", 200],
          ["/healthz", 200],
          ["/api", 404],
          ["/api/cards/pl_2026_27_mw15", 404],
          ["/published/pl_2026_27_mw15.json", 200],
          ["/api/editorial/cards/pl_2026_27_mw15", 401],
        ]
      : [
      ["/", 200],
      ["/healthz", 200],
      ["/api", 404],
      ["/api/cards/pl_2026_27_mw15", 401],
      ["/published/pl_2026_27_mw15.json", 404],
        ];

    for (const [path, expected] of cases) {
      const response = await fetch(
        new URL(path, `http://${process.env.SMOKE_VIEWER_HOST}:8080`),
      );
      if (response.status !== expected) {
        throw new Error(`${path}: expected ${expected}, got ${response.status}`);
      }
      console.log(`${path} -> ${response.status}`);
      if (path === "/published/pl_2026_27_mw15.json" && expected === 200) {
        const card = await response.json();
        if (
          card.title !== "Container smoke card" ||
          card.revision !== 1
        ) {
          throw new Error("The public reader returned an unexpected edition.");
        }
      }
    }
  '
}

wait_for_routes() {
  local mode="$1"
  local attempt=0
  while [ "$attempt" -lt 30 ]; do
    if check_routes "$mode" >/dev/null 2>&1; then
      check_routes "$mode"
      return
    fi
    attempt=$((attempt + 1))
    sleep 1
  done
  docker logs "$viewer_name" >&2
  docker logs "$api_name" >&2
  fail "Timed out waiting for the viewer and API route."
}

echo "Building restricted viewer image..."
docker build --quiet --tag "$viewer_image" .
viewer_image_built=1

echo "Building public viewer image..."
docker build --quiet --build-arg VITE_CARD_ACCESS_MODE=public \
  --tag "$public_viewer_image" .
public_viewer_image_built=1

echo "Building private API image..."
docker build --quiet --file deploy/Dockerfile.api --tag "$api_image" .
api_image_built=1

docker network create "$network_name" >/dev/null
network_created=1
docker volume create "$volume_name" >/dev/null
volume_created=1

echo "Starting API on a private test network..."
start_api restricted
wait_for_api restricted
write_test_draft

api_port_bindings="$(docker inspect --format '{{json .HostConfig.PortBindings}}' "$api_name")"
if [ "$api_port_bindings" != "null" ] && [ "$api_port_bindings" != "{}" ]; then
  fail "The API container unexpectedly has host-published ports: $api_port_bindings"
fi
echo "API has no host-published ports."

docker run --detach \
  --name "$viewer_name" \
  --network "$network_name" \
  "$viewer_image" >/dev/null
viewer_created=1

docker exec "$viewer_name" nginx -t
wait_for_routes restricted

docker rm -f "$viewer_name" >/dev/null
viewer_created=0
docker rm -f "$api_name" >/dev/null
api_created=0

echo "Replacing the restricted API while retaining its named volume..."
start_api restricted
wait_for_api restricted
verify_test_draft
docker rm -f "$api_name" >/dev/null
api_created=0

echo "Starting the public API without a group ID..."
start_api public
wait_for_api public
approve_test_card

docker run --detach \
  --name "$viewer_name" \
  --network "$network_name" \
  "$public_viewer_image" >/dev/null
viewer_created=1

docker exec "$viewer_name" nginx -t
wait_for_routes public

echo "Public and restricted container smoke checks passed."
