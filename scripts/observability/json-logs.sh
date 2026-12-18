#!/usr/bin/env bash
# Disposable demo: synthetic credentials, loopback ephemeral ports, owned volumes.
set -euo pipefail
export CI_PROJECT_PREFIX=devops-obs
source "$(dirname "$0")/../ci/common.sh"
compose+=(-f compose.monitoring.yaml -f compose.observability-test.yaml)
"${compose[@]}" config --quiet
"${compose[@]}" build app nginx
"${compose[@]}" pull mysql prometheus grafana
"${compose[@]}" up -d --no-build --pull never --wait --wait-timeout 180
python3 scripts/observability/verify-json-logs.py --env-file "$task_dir/compose.env" "$@"
