module.exports = {
  extends: ['@commitlint/config-conventional'],
  defaultIgnores: false,
  rules: {
    'type-enum': [2, 'always', [
      'feat', 'fix', 'docs', 'style', 'refactor', 'perf',
      'test', 'build', 'ci', 'chore', 'revert',
    ]],
    'header-max-length': [2, 'always', 72],
    'subject-case': [0],
    // Conventional Commits allows either marker independently.
    'breaking-change-exclamation-mark': [0],
  },
};
