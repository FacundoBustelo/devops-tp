#!/usr/bin/env bash
# Verify the publisher's metadata using anonymous pulls and an isolated Compose project.
set -euo pipefail
: "${RELEASE_METADATA:?}" "${RELEASE_TAG:?}" "${RELEASE_REVISION:?}"
bash "$(dirname "$0")/validate-tag.sh" "$RELEASE_TAG"
export CI_PROJECT_PREFIX=devops-pull CI_APP_VERSION="${RELEASE_TAG#v}"
source "$(dirname "$0")/common.sh"
# An empty Docker config proves that public pulls require no stored credentials.
export DOCKER_CONFIG="$task_dir/docker-config"
mkdir -p "$DOCKER_CONFIG"
python3 - "$task_dir/published.json" <<'PY'
import json, os, re, subprocess, sys
from pathlib import Path

metadata = json.loads(Path(os.environ['RELEASE_METADATA']).read_text())
assert metadata['version'] == os.environ['RELEASE_TAG'][1:]
assert metadata['revision'] == os.environ['RELEASE_REVISION']
assert re.fullmatch(r'[0-9a-f]{40}', metadata['revision'])
assert len(metadata['images']) == 2
services = {}
for suffix, targets in [('php', ('init', 'app')), ('nginx', ('nginx',))]:
    name = f'facubus/devops-tp-{suffix}:{metadata["version"]}'
    matches = [item for item in metadata['images'] if item['image'] == name]
    assert len(matches) == 1, name
    item = matches[0]
    assert item['platform'] == 'linux/amd64'
    assert re.fullmatch(r'sha256:[0-9a-f]{64}', item['digest'])
    reference = name.rsplit(':', 1)[0] + '@' + item['digest']
    subprocess.run(['docker', 'pull', '--platform', 'linux/amd64', reference], check=True)
    info = json.loads(subprocess.check_output(['docker', 'image', 'inspect', reference]))[0]
    assert info['Id'] == item['id'], reference
    assert (info['Os'], info['Architecture']) == ('linux', 'amd64')
    assert reference in info['RepoDigests']
    labels = info['Config']['Labels']
    assert labels['org.opencontainers.image.version'] == metadata['version']
    assert labels['org.opencontainers.image.revision'] == metadata['revision']
    for service in targets:
        services[service] = {'image': reference, 'platform': 'linux/amd64'}
    print(f'Verified {reference}: {item["platform"]}, version and revision match Actions', flush=True)
Path(sys.argv[1]).write_text(json.dumps({'services': services}))
PY
compose+=(-f "$task_dir/published.json")
"${compose[@]}" config --quiet
"${compose[@]}" pull mysql
"${compose[@]}" up -d --no-build --pull never --wait --wait-timeout 240
init_id=$("${compose[@]}" ps -a -q init)
test "$(docker inspect --format '{{.State.ExitCode}}' "$init_id")" = 0
"${compose[@]}" ps -a
"${compose[@]}" exec -T app php scripts/verify-runtime.php
address=$("${compose[@]}" port nginx 8080)
mkdir -p "$task_dir/scripts" "$task_dir/docs/openapi" "$task_dir/vendor/swagger-api/swagger-ui"
cp scripts/verify-docs.mjs "$task_dir/scripts/"
cp docs/openapi/openapi.json "$task_dir/docs/openapi/"
"${compose[@]}" cp app:/var/www/html/vendor/swagger-api/swagger-ui/dist "$task_dir/vendor/swagger-api/swagger-ui/dist"
node "$task_dir/scripts/verify-docs.mjs" "http://$address"
echo 'Published images verified: anonymous digest pulls, OCI labels, init, health, runtime and HTTP passed.'
