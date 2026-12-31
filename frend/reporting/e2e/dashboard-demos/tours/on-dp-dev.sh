#!/bin/bash
# Makes the tours of the docs site on the development server: rebuilds each dashboard for real in the Canvas of dp-dev, proves it the same as
# the one that ships, and leaves its tour (helpers/dashboard-demos/tour-shots.ts). dp-dev keeps everything it has: the canvas and the dashboard
# of the test are its own, and are taken back at the end.
#   bash frend/reporting/e2e/dashboard-demos/tours/on-dp-dev.sh <a folder for the results> ['DD02|DD12|Country Sales']     the tours: <folder>/tours/
# To watch a dashboard being built instead, click by click: the step-through page, /?test=dd-sales-overview
set -euo pipefail
OUT=$(mkdir -p "$1" && cd "$1" && pwd)
REPO=$(cd "$(dirname "$0")/../../../../.." && pwd)
exec docker run --rm --init --name "datapallas-tours-$$" --network bridge_current_host_cross_containers_net --shm-size=1g --memory 6g \
  -v "$REPO:$REPO" -v "$OUT:/out" -w "$REPO/frend/reporting" \
  ${NODE_MODULES:+-v "$NODE_MODULES:$REPO/frend/reporting/node_modules:ro"} \
  -e PORTABLE_EXECUTABLE_DIR=/tmp/none -e TEST_ENV=web -e RUNNING_IN_E2E=true -e E2E_JSON_REPORT=/out/playwright.json -e E2E_GREP="${2:-DD02|DD12|Country Sales}" \
  -e E2E_DD_WRITE_CANVASES="${E2E_DD_WRITE_CANVASES:-}" \
  -e E2E_CHROMIUM_EXECUTABLE=/opt/chrome-for-testing/chrome-linux64/chrome \
  datapallas-ci node_modules/.bin/ts-node -T --project e2e/tsconfig.e2e.json e2e/dashboard-demos/tours/run.ts
