const js = require('@eslint/js'), globals = require('globals');

module.exports = [
  { ignores: ['assets/', 'build*/'] },
  js.configs.recommended,
  { rules: { 'no-empty': ['error', { allowEmptyCatch: true }] }, languageOptions: { globals: { ...globals.browser, WaveSurfer: 'readonly' } } },
  { files: ['**/*.test.js', 'checks/*.js'], languageOptions: { sourceType: 'commonjs', globals: { ...globals.node, $: 'readonly' } } },
];
