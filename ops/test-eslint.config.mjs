import globals from 'globals';
// Catch missing helper variables in Node tests and Playwright browser callbacks.
// No formatting/style rules and no runtime dependencies.
export default [{
  files: ['**/*.mjs'],
  languageOptions: {
    ecmaVersion: 'latest',
    sourceType: 'module',
    globals: { ...globals.node, ...globals.browser },
  },
  rules: { 'no-undef': 'error' },
}];
