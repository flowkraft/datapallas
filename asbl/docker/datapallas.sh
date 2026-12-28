#!/bin/bash
set -euo pipefail

# Minimal CLI forwarder
# Usage: ./datapallas.sh <args...>
# For example: ./datapallas.sh job burst samples/burst/Payslips.pdf

COMPOSE_FILE="docker-compose.yml"
SERVICE_NAME="datapallas-server"

if [ "$#" -eq 0 ]; then
  echo "Usage: $0 <datapallas CLI args...>"
  echo "This script forwards the arguments to the 'datapallas' CLI inside the service container."
  exit 2
fi

# Forward args to the service's datapallas.sh CLI using docker compose
exec docker compose -f "$COMPOSE_FILE" run --rm "$SERVICE_NAME" datapallas.sh "$@"
