import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['node_modules/**', 'prisma/migrations/**'] },
  js.configs.recommended,
  { languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: { ...globals.node } },
    rules: { 'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }], 'no-console': 'off', eqeqeq: ['error', 'always'], 'no-var': 'error', 'prefer-const': 'error' } },
  { files: ['tests/**'], languageOptions: { globals: { ...globals.node, ...globals.vitest } } },
];
