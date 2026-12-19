import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/**', 'node_modules/**', 'media/**'] },
  js.configs.recommended,
  {
    rules: {
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-var': 'error',
      'prefer-const': 'error',
      'max-len': [
        'error',
        { code: 120, ignoreUrls: true, ignoreStrings: true, ignoreTemplateLiterals: true, ignoreRegExpLiterals: true },
      ],
    },
  },
  // The extension host: CommonJS modules, Node.
  { files: ['src/host/**/*.js'], languageOptions: { sourceType: 'commonjs', globals: globals.node } },
  // The webview: ES modules in the browser, with the VS Code webview API.
  {
    files: ['src/webview/**/*.js'],
    languageOptions: { sourceType: 'module', globals: { ...globals.browser, acquireVsCodeApi: 'readonly' } },
  },
  // Pure logic and the MCP server: ES modules; core also runs in the host and the webview.
  { files: ['src/core/**/*.mjs', 'src/mcp/**/*.mjs'], languageOptions: { sourceType: 'module', globals: globals.node } },
  // Tests keep their compact one-line style; the line length rule is for the code under src.
  {
    files: ['test/**/*.mjs', 'scripts/**/*.mjs', '*.mjs'],
    languageOptions: { sourceType: 'module', globals: globals.node },
    rules: { 'max-len': 'off' },
  },
];
