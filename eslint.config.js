const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  ...expoConfig,
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      '.expo/**',
      'web-build/**',
      // Deno entry points and Deno tests: Deno globals and remote imports. Everything else in supabase/ is linted.
      'supabase/functions/**/index.ts',
      'supabase/functions/**/*.deno.test.ts',
    ],
  },
]);
