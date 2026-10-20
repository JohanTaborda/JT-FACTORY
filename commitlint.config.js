// Conventional Commits (ver "Flujo de Git" en docs/oficina-factory.md).
// El alcance es opcional y libre, pero en minúscula (config-conventional 21 ya no lo exige).
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'type-enum': [
      2,
      'always',
      ['feat', 'fix', 'test', 'refactor', 'docs', 'style', 'perf', 'build', 'ci', 'chore', 'revert'],
    ],
    'header-max-length': [2, 'always', 72],
    'scope-case': [2, 'always', 'lower-case'],
  },
}
