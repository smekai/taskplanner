const js = require('@eslint/js');
const tseslint = require('typescript-eslint');

const production = [
  'src/**/*.ts',
  'mcp/src/**/*.ts',
  'views/vscode/src/**/*.ts',
  'views/mcp-app/board/**/*.ts',
  'views/claude/mod/src/**/*.ts',
];

module.exports = tseslint.config(
  { ignores: ['dist/**', 'node_modules/**', 'esbuild.js', '**/dist/**', 'views/*/ui/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: __dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-floating-promises': ['error', { checkThenables: true }],
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/no-unnecessary-condition': 'error',
      '@typescript-eslint/only-throw-error': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/prefer-readonly': 'error',
      '@typescript-eslint/require-await': 'error',
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/use-unknown-in-catch-callback-variable': 'error',
    },
  },
  {
    files: production,
    rules: {
      complexity: ['error', 10],
      'max-depth': ['error', 3],
      'max-lines-per-function': ['error', { max: 50, skipBlankLines: true }],
      'max-params': ['error', 4],
      'no-nested-ternary': 'error',
    },
  },
  {
    files: ['src/core/**/*.ts', 'mcp/src/**/*.ts'],
    rules: {
      '@typescript-eslint/consistent-type-assertions': [
        'error',
        {
          assertionStyle: 'as',
          objectLiteralTypeAssertions: 'never',
        },
      ],
    },
  },
  {
    files: ['src/core/**/*.ts', 'test/core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [{ name: 'vscode', message: 'Core is harness-free: no VS Code API.' }],
          patterns: [
            {
              group: ['**/views/**', '**/mcp/**'],
              message: 'Core is harness-free: it must not import a harness (views/*, mcp/).',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['mcp/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [{ name: 'vscode', message: 'The MCP server runs outside VS Code.' }],
          patterns: [
            {
              group: ['**/views/**'],
              message: 'A harness imports only core and itself (mcp/ must not import views/*).',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['views/vscode/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/mcp/**', '**/claude/**', '**/cursor/**', '**/codex/**', '**/mcp-app/**'],
              message: 'A harness imports only core and itself (views/vscode).',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['views/mcp-app/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'fs', message: 'views/mcp-app runs in the browser.' },
            { name: 'path', message: 'views/mcp-app runs in the browser.' },
            { name: 'os', message: 'views/mcp-app runs in the browser.' },
          ],
          patterns: [
            { group: ['node:*'], message: 'views/mcp-app runs in the browser.' },
            {
              group: ['**/src/**', '**/mcp/**', '**/views/**'],
              message:
                'views/mcp-app is self-contained: it talks to the server only through MCP tools.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['views/claude/mod/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'fs',
              message:
                'The Claude Code mod is a neutral bundle with no node fs; read through $.fs.',
            },
            {
              name: 'path',
              message: 'The Claude Code mod is a neutral bundle; use its own path helpers.',
            },
            { name: 'os', message: 'The Claude Code mod is a neutral bundle.' },
          ],
          patterns: [
            { group: ['node:*'], message: 'The Claude Code mod is a neutral bundle.' },
            {
              group: ['**/vscode/**', '**/cursor/**', '**/codex/**', '**/mcp-app/**', '**/mcp/**'],
              message: 'A harness imports only core and itself (views/claude).',
            },
            {
              group: ['**/core/store/**', '**/core/config/configManager*'],
              message: 'This part of core needs node fs, which the mod does not have.',
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      'test/**/*.ts',
      'mcp/test/**/*.ts',
      'views/*/test/**/*.ts',
      'views/claude/mod/test/**/*.ts',
    ],
    rules: {
      '@typescript-eslint/no-floating-promises': 'off',
      '@typescript-eslint/no-unnecessary-condition': 'off',
      '@typescript-eslint/prefer-readonly': 'off',
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'CallExpression:matches([callee.name=/^(it|test)$/], [callee.object.name=/^(it|test)$/], [callee.object.object.name=/^(it|test)$/], [callee.callee.object.name=/^(it|test)$/], [callee.callee.object.object.name=/^(it|test)$/], [callee.tag.object.name=/^(it|test)$/]) > :function :matches(IfStatement, ForStatement, ForOfStatement, ForInStatement, WhileStatement, DoWhileStatement, TryStatement)',
          message:
            'No logic in a test body: use it.each for a table, or a helper below the tests for a loop (code-quality skill, Part 2).',
        },
      ],
    },
  },
);
