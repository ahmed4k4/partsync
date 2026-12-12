import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
  },
])
  // import reactHooks from 'eslint-plugin-react-hooks'
  // import reactRefresh from 'eslint-plugin-react-refresh'

  // const hooks = reactHooks.configs['recommended-latest']
  // const refresh = reactRefresh.configs.vite

  // const jsxVars = {
  //   rules: {
  //     'jsx-uses-vars': {
  //       create(context) {
  //         function markName(name) {
  //           if (!name) return
  //           if (name.type === 'JSXIdentifier') {
  //             context.markVariableAsUsed(name.name)
  //             return
  //           }
  //           if (name.type === 'JSXMemberExpression') markName(name.object)
  //         }
  //         return {
  //           JSXOpeningElement(node) {
  //             markName(node.name)
  //           },
  //         }
  //       },
  //     },
  //   },
  // }

  // export default [
  //   { ignores: ['dist'] },
  //   {
  //     files: ['**/*.{js,jsx}'],
  //     plugins: {
  //       ...hooks.plugins,
  //       ...refresh.plugins,
  //       local: jsxVars,
  //     },
  //     languageOptions: {
  //       parserOptions: { ecmaFeatures: { jsx: true } },
  //     },
  //     rules: {
  //       ...hooks.rules,
  //       ...refresh.rules,
  //       'local/jsx-uses-vars': 'error',
  //       'no-constant-condition': ['error', { checkLoops: false }],
  //       'no-dupe-args': 'error',
  //       'no-dupe-keys': 'error',
  //       'no-func-assign': 'error',
  //       'no-unreachable': 'error',
  //       'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
  //       'react-refresh/only-export-components': 'warn',
  //       'valid-typeof': 'error',
  //     },
  //   },
  // ]
