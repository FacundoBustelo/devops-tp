#!/usr/bin/env python3
"""Validate JSON events from real FPM stderr; save only allowlisted evidence."""
import argparse
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import subprocess
import time
import uuid

from verify import Verification, require


def docker(v, *args):
    result = subprocess.run(['docker', *args], capture_output=True, text=True, env=v.environment)
    require(result.returncode == 0, 'Docker inspection/log extraction failed')
    return result


def events(stream):
    selected = []
    for line in stream.splitlines():
        # Startup diagnostics are outside the application event contract.
        if 'http_request_completed' in line or 'application_exception' in line:
            event = json.loads(line)  # Prefixes or malformed JSON must fail.
            require(set(event) == {'message', 'context', 'level', 'level_name', 'channel', 'datetime', 'extra'}, 'Unexpected Monolog fields')
            require(event['channel'] == 'http' and event['extra'] == {}, 'Unexpected channel/extra')
            require(datetime.fromisoformat(event['datetime']).utcoffset().total_seconds() == 0, 'Timestamp is not UTC')
            context = event['context']
            require(context['event'] == event['message'], 'Event name mismatch')
            require(str(uuid.UUID(context['request_id'])) == context['request_id'], 'Invalid UUID')
            selected.append(event)
    return selected


def verify(v):
    for service in ['app', 'nginx']:
        container = v.run('ps', '-q', service).strip()
        config = json.loads(docker(v, 'inspect', '--format', '{{json .HostConfig.LogConfig}}', container).stdout)
        require(config == {'Type': 'json-file', 'Config': {'max-size': '10m', 'max-file': '3'}}, 'Runtime rotation mismatch')
    container = v.run('ps', '-q', 'app').strip()
    started = datetime.now(timezone.utc).isoformat()
    marker = 'forbidden-json-secret-' + uuid.uuid4().hex
    requests = []
    for path, expected in [('ok', 200), ('missing-' + marker, 404), ('failure', 500)]:
        status, headers, body = v.http(v.port('nginx', 8080) + '/api/test/json-logs/' + path + '?token=' + marker,
                                      method='POST', headers={'Accept': 'application/json', 'Content-Type': 'application/json',
                                                             'Authorization': 'Bearer ' + marker, 'Cookie': 'session=' + marker,
                                                             'X-Request-ID': marker},
                                      data=json.dumps({'password': marker, 'token': marker}).encode())
        require(status == expected, 'Deterministic fixture response mismatch')
        require(b'forbidden-' not in body, 'Exception leaked into response')
        requests.append({'response_status': status, 'response_request_id': headers.get('X-Request-ID')})
        v.correlation(headers, status)
    ids = [r['response_request_id'] for r in requests]
    require(len(set(ids)) == 3, 'Request IDs were reused')
    deadline = time.monotonic() + 10
    while True:
        logs = docker(v, 'logs', '--since', started, container)
        parsed = events(logs.stderr)
        completed = [e for e in parsed if e['message'] == 'http_request_completed']
        if len(completed) >= 3:
            break
        require(time.monotonic() < deadline, 'FPM stderr events missing')
        time.sleep(0.1)
    require(not events(logs.stdout), 'Application events were sent to stdout')
    require(len(completed) == 3, 'Expected exactly one completion per API request')
    evidence = []
    for request, event in zip(requests, completed):
        context = event['context']
        status = request['response_status']
        require(set(context) == {'event', 'request_id', 'method', 'route', 'status', 'duration_ms'}, 'Unsafe completion context')
        require(context['request_id'] == request['response_request_id'] and context['status'] == status, 'Response/event mismatch')
        require(context['method'] == 'POST', 'Method mismatch')
        require(isinstance(context['duration_ms'], (int, float)) and math.isfinite(context['duration_ms']) and context['duration_ms'] >= 0, 'Invalid duration')
        require((event['level_name'], event['level']) == {200: ('INFO', 200), 404: ('WARNING', 300), 500: ('ERROR', 400)}[status], 'Level mismatch')
        audit = json.loads(v.helper('audit', context['request_id']))
        require(audit == {'request_id': request['response_request_id'], 'status': status}, 'Audit mismatch')
        evidence.append({**request, 'audit': audit, 'application_stderr': event})
    exceptions = [e for e in parsed if e['message'] == 'application_exception']
    require(len(exceptions) == 1, 'Expected one sanitized exception')
    require(set(exceptions[0]['context']) == {'event', 'request_id', 'exception_type'}, 'Unsafe exception context')
    require(exceptions[0]['context']['request_id'] == ids[2] and exceptions[0]['context']['exception_type'] == 'RuntimeException', 'Exception correlation mismatch')
    # Reuse the existing pre-Laravel 413 regression, including file/stream scans.
    v.rejected_request_logging()
    all_logs = v.run('logs', '--no-color', '--no-log-prefix')
    require(marker not in all_logs and 'forbidden-json-exception-secret' not in all_logs, 'Secret marker leaked')
    nginx = [json.loads(line) for line in v.run('logs', '--no-color', '--no-log-prefix', 'nginx').splitlines() if line.startswith('{')]
    for event in nginx:
        require(set(event) == {'source', 'status', 'duration_seconds'} and event['source'] == 'nginx', 'Unsafe access event')
        require(math.isfinite(event['duration_seconds']) and event['duration_seconds'] >= 0, 'Invalid access duration')
    rejected = next(e for e in nginx if e['status'] == 413)
    print('PASS JSON: 3 completions, INFO/WARNING/ERROR, UTC, finite durations, unique UUIDs, response/audit correlation; 1 sanitized exception; FPM stderr without prefixes; no secret markers; runtime rotation; pre-Laravel 413', flush=True)
    return {'verified_at_utc': datetime.now(timezone.utc).isoformat(), 'result': 'PASS',
            'application_stream': 'stderr', 'completions': 3, 'json_parse': 'PASS', 'secret_markers_absent': True,
            'rotation': {'driver': 'json-file', 'max-size': '10m', 'max-file': '3'},
            'requests': evidence, 'exception': exceptions[0], 'nginx_413': rejected}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--env-file', required=True)
    parser.add_argument('--evidence', type=Path)
    args = parser.parse_args()
    result = verify(Verification(args.env_file))
    if args.evidence:
        args.evidence.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
