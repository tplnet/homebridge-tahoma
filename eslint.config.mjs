import js from '@eslint/js';
import globals from 'globals';
import tseslint from '@typescript-eslint/eslint-plugin';
import tsParser from '@typescript-eslint/parser';

export default [
    {
        ignores: ['**/dist'],
    },
    js.configs.recommended,
    ...tseslint.configs['flat/recommended'],
    {
        files: ['**/*.ts', '**/*.tsx'],
        languageOptions: {
            parser: tsParser,
            ecmaVersion: 2018,
            sourceType: 'module',
            // Type information for no-floating-promises
            parserOptions: {
                project: './tsconfig.json',
                tsconfigRootDir: import.meta.dirname,
            },
        },

        rules: {
            quotes: ['warn', 'single'],

            indent: ['warn', 4, {
                SwitchCase: 1,
            }],

            semi: ['warn', 'always'],
            'comma-dangle': ['warn', 'always-multiline'],
            'dot-notation': 'off',
            eqeqeq: 'warn',
            curly: ['warn', 'all'],
            'brace-style': ['warn'],
            'prefer-arrow-callback': ['warn'],
            'max-len': ['warn', 140],
            'no-console': ['warn'],
            'no-non-null-assertion': ['off'],
            'comma-spacing': ['error'],

            'no-multi-spaces': ['warn', {
                ignoreEOLComments: true,
            }],

            'lines-between-class-members': ['warn', 'always', {
                exceptAfterSingleLine: true,
            }],

            '@typescript-eslint/explicit-function-return-type': 'off',
            '@typescript-eslint/no-non-null-assertion': 'off',
            '@typescript-eslint/explicit-module-boundary-types': 'off',
            '@typescript-eslint/no-explicit-any': 'off',
            // A promise nobody waits for must handle its own errors (no process-wide handlers)
            '@typescript-eslint/no-floating-promises': 'error',
        },
    },
    // The settings page: plain JavaScript in the browser, the Homebridge UI provides the object `homebridge`
    {
        files: ['homebridge-ui/public/**/*.js'],
        languageOptions: { globals: { ...globals.browser, homebridge: 'readonly' } },
    },
    {
        files: ['homebridge-ui/*.js'],
        languageOptions: { globals: globals.node },
    },
];
