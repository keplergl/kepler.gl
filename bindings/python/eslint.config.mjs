// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

import js from '@eslint/js';
import tsPlugin from '@typescript-eslint/eslint-plugin';
import {defineConfig} from 'eslint/config';
import prettier from 'eslint-plugin-prettier/recommended';
import reactHooks from 'eslint-plugin-react-hooks';

const unusedVars = ['warn', {argsIgnorePattern: '^_', varsIgnorePattern: '^_'}];

export default defineConfig(
  {
    files: ['src/**/*.{js,ts,tsx}'],
    extends: [js.configs.recommended, prettier],
    plugins: {'react-hooks': reactHooks},
    rules: {
      'no-undef': 'off',
      'no-unused-vars': unusedVars,
      'no-constant-condition': ['error', {checkLoops: false}],
      'prefer-spread': 'warn',
      'prefer-template': 'warn',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn'
    }
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [tsPlugin.configs['flat/recommended']],
    rules: {
      '@typescript-eslint/ban-ts-comment': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-require-imports': 'off',
      '@typescript-eslint/no-empty-function': 'error',
      '@typescript-eslint/no-unused-vars': unusedVars
    }
  }
);
