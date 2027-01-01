import babelParser from '@babel/eslint-parser';
import reactHooks from 'eslint-plugin-react-hooks';

/** Babel reads the files, because TypeScript 7 has no parser that ESLint could call. */
const reads = (...plugins) => ({
  parser: babelParser,
  parserOptions: { requireConfigFile: false, babelOptions: { babelrc: false, configFile: false, parserOpts: { plugins } } },
});

/**
 * The two rules of React hooks; types are the business of `pnpm typecheck`. The plugin's other rules prepare code for
 * the React Compiler, which this project does not use. An effect that reads a value without having to run again for it
 * takes it through `useEffectEvent`.
 */
export default [
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    plugins: { 'react-hooks': reactHooks },
    rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'error' },
  },
  { files: ['apps/web/src/**/*.ts'], languageOptions: reads('typescript') },
  { files: ['apps/web/src/**/*.tsx'], languageOptions: reads('typescript', 'jsx') },
];
