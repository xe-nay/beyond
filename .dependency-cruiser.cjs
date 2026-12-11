// Architecture rules checked by scripts/arch-check.mjs (see ARCHITECTURE.md, section 1).
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    { name: 'no-cycles', severity: 'error', comment: 'Import cycles make ownership unclear and break load order.', from: {}, to: { circular: true } },
    {
      name: 'domain-is-pure', severity: 'error',
      comment: 'src/domain holds the business rules: plain TypeScript, no React, React Native, Expo, store or screens.',
      from: { path: '^src/domain/' },
      // Anything in src/ outside src/domain is app code (store, catalog, services, components).
      to: { path: ['^node_modules/(react|react-native|expo|@expo|zustand)', '^src/(?!domain/)', '^app/'] },
    },
    {
      name: 'screens-only-from-router', severity: 'error',
      comment: 'Screens under app/ are routes; shared code belongs in src/.',
      from: { path: '^src/' },
      to: { path: '^app/' },
    },
    {
      name: 'screens-do-not-import-screens', severity: 'error',
      comment: 'One screen importing another hides shared code in a route; move it to src/.',
      from: { path: '^app/' },
      to: { path: '^app/' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: ['\\.test\\.', '__tests__', 'node_modules'] },
    tsConfig: { fileName: 'tsconfig.json' },
    tsPreCompilationDeps: true,
  },
};
