import { defineConfig } from 'vitest/config';

/**
 * Tests that need a browser: `pnpm build`, then `pnpm test:browser`. They are not a part of `pnpm test`, because they
 * want Playwright and its Chromium (`npm i -g playwright && playwright install chromium`). `QA_BROWSER=firefox` or
 * `QA_BROWSER=webkit` runs them in another browser, which has to be installed the same way.
 */
export default defineConfig({
  test: {
    include: ['apps/web/qa/*.browser.ts'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
