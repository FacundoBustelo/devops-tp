import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const cli = resolve(root, 'scripts/ci/lint-commits.mjs');
function lint(message, args = [], cwd = root) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd, input: message, encoding: 'utf8',
  });
  assert.ifError(result.error);
  return result;
}

test('accept Spanish, English, capitals, every allowed type and breaking changes', () => {
  const messages = [
    'feat(auth): agregar login', 'docs: actualizar instrucciones',
    'fix: Corregir API de GIPHY', 'feat!: remove old API',
    'feat(api)!: cambiar respuesta',
    'feat: cambiar respuesta\n\nBREAKING CHANGE: usar el nuevo contrato',
    'feat(api)!: cambiar respuesta\n\nBREAKING CHANGE: usar el nuevo contrato',
    'docs: ' + 'a'.repeat(66),
    ...['feat', 'fix', 'docs', 'style', 'refactor', 'perf', 'test', 'build', 'ci', 'chore', 'revert']
      .map(type => `${type}: actualizar archivos`),
  ];
  for (const message of messages) {
    const result = lint(message);
    assert.equal(result.status, 0, `${message}\n${result.stdout}${result.stderr}`);
  }
});

test('reject invalid headers and messages normally ignored by commitlint', () => {
  for (const message of [
    '', ' ', '\n', ' \t\n\r\n',
    'agregar login', 'unknown: agregar login', 'feat:', 'feat: ',
    'feat(auth):', 'feat: ' + 'a'.repeat(67),
    "Merge branch 'main' into feature", 'Merge pull request #1 from example/topic',
    'Revert "old change"', 'v1.2.3', 'Automatic merge main into feature',
    'fixup! feat: agregar login',
  ]) {
    assert.notEqual(lint(message).status, 0, message);
  }
});

test('PR range excludes base history and synthetic merge, checks every own commit', () => {
  const dir = mkdtempSync(join(tmpdir(), 'devops-commits-'));
  function git(...args) {
    const result = spawnSync('git', args, {
      cwd: dir, encoding: 'utf8',
      env: { ...process.env, GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.test',
        GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.test' },
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  }
  function commit(message) {
    git('-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgSign=false',
      'commit', '--allow-empty', '--allow-empty-message', '--cleanup=verbatim', '-m', message);
    return git('rev-parse', 'HEAD');
  }
  try {
    git('init', '--initial-branch=main');
    const base = commit('legacy history without a type');
    git('checkout', '-b', 'valid');
    const head = commit('feat(auth): agregar login');
    git('checkout', '-b', 'empty-messages', head);
    for (const message of ['', ' \t\n\r\n']) {
      const previousHead = git('rev-parse', 'HEAD');
      const emptyCommit = commit(message);
      let result = lint('', ['--from', previousHead, '--to', emptyCommit], dir);
      assert.equal(result.status, 1, result.stdout + result.stderr);
      assert.ok(result.stderr.includes(emptyCommit), result.stderr);
      assert.match(result.stderr, /must not be empty/);

      const validAfterEmpty = commit('fix: corregir login');
      result = lint('', ['--from', previousHead, '--to', validAfterEmpty], dir);
      assert.equal(result.status, 1, result.stdout + result.stderr);
      assert.ok(result.stderr.includes(emptyCommit), result.stderr);
      // Empty messages already reachable from the base remain excluded.
      assert.equal(lint('', ['--from', emptyCommit, '--to', validAfterEmpty], dir).status, 0);
    }
    git('checkout', 'valid');
    const title = 'docs: actualizar instrucciones';
    assert.equal(lint('', ['--from', base, '--to', head], dir).status, 0);
    assert.equal(lint(title).status, 0);
    assert.notEqual(lint('invalid PR title').status, 0);

    git('checkout', 'main');
    commit('another old invalid main commit');
    const updatedBase = git('rev-parse', 'HEAD');
    git('-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgSign=false',
      'merge', '--no-ff', 'valid', '-m', 'Merge pull request #123');
    const syntheticMerge = git('rev-parse', 'HEAD');
    assert.equal(lint('', ['--from', updatedBase, '--to', head], dir).status, 0);
    assert.notEqual(lint('', ['--from', updatedBase, '--to', syntheticMerge], dir).status, 0);

    git('checkout', 'valid');
    commit('invalid intermediate commit');
    const invalidHead = commit('fix: corregir login');
    assert.equal(lint(title).status, 0);
    assert.notEqual(lint('', ['--from', updatedBase, '--to', invalidHead], dir).status, 0);

    git('checkout', '-b', 'merge-main', head);
    git('-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgSign=false',
      'merge', '--no-ff', updatedBase, '-m', "Merge branch 'main' into feature");
    assert.notEqual(lint('', ['--from', updatedBase, '--to', 'HEAD'], dir).status, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CI Required fails closed on PRs and only accepts skipped PR checks on releases', () => {
  const workflow = readFileSync(resolve(root, '.github/workflows/ci.yml'), 'utf8');
  const script = workflow.slice(workflow.indexOf('          test "$QUALITY"'))
    .split('\n').map(line => line.replace(/^ {10}/, '')).join('\n');
  assert.ok(script.startsWith('test "$QUALITY"'));
  const pr = { QUALITY: 'success', PHPUNIT: 'success', OBSERVABILITY: 'success',
    ORACLE: 'success', CONVENTIONAL_COMMITS: 'success', EVENT_NAME: 'pull_request' };
  const release = { ...pr, EVENT_NAME: 'push', ORACLE: 'skipped', CONVENTIONAL_COMMITS: 'skipped' };
  function gate(env) {
    return spawnSync('bash', ['-e', '-c', script], { env: { ...process.env, ...env } }).status;
  }
  assert.equal(gate(pr), 0);
  assert.equal(gate(release), 0);
  for (const key of ['QUALITY', 'PHPUNIT', 'OBSERVABILITY', 'ORACLE', 'CONVENTIONAL_COMMITS']) {
    for (const result of ['failure', 'cancelled', 'skipped']) {
      assert.notEqual(gate({ ...pr, [key]: result }), 0, `${key}=${result}`);
    }
  }
  for (const key of ['ORACLE', 'CONVENTIONAL_COMMITS']) {
    for (const result of ['success', 'failure', 'cancelled']) {
      assert.notEqual(gate({ ...release, [key]: result }), 0, `${key}=${result}`);
    }
  }
  assert.match(workflow, /types: \[opened, synchronize, reopened, edited\]/);
});
