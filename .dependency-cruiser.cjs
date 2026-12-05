/**
 * Architecture boundaries, enforced in CI (`pnpm boundaries`).
 *
 * The rules keep the engine reusable across clients:
 * - shared packages never reach into an app;
 * - apps never import each other's source;
 * - code that runs in a browser (storefront, admin, client-side packages) never pulls in the
 *   database layer or the server-only environment schema, which hold credentials;
 * - `@store/core` stays pure so pricing maths is identical on client and server.
 */
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'packages-not-to-apps',
      severity: 'error',
      comment: 'A shared package must not import from an app. Move the code into a package instead.',
      from: { path: '^packages/' },
      to: { path: '^apps/' },
    },
    {
      name: 'no-cross-app-imports',
      severity: 'error',
      comment: 'Apps talk to each other over HTTP, never by importing source. Share code through packages/*.',
      from: { path: '^apps/([^/]+)/' },
      to: { path: '^apps/', pathNot: '^apps/$1/' },
    },
    {
      name: 'browser-code-not-to-server-packages',
      severity: 'error',
      comment:
        'Browser-facing code must not import @store/db or @store/config (DB access and server secrets). ' +
        'Call the API instead.',
      from: {
        path: '^(apps/(storefront|admin)|packages/(storefront-kit|ui|sdk|analytics|core))/',
      },
      to: { path: '^packages/(db|config)/' },
    },
    {
      name: 'core-is-pure',
      severity: 'error',
      comment: '@store/core is imported by both client and server, so it must not depend on other internal packages.',
      from: { path: '^packages/core/' },
      to: { path: '^packages/', pathNot: '^packages/core/' },
    },
    {
      name: 'internal-package-declared',
      severity: 'error',
      comment:
        'An @store/* import that does not resolve means the package is missing from this ' +
        "workspace's package.json. Declare it (and check the rules above still allow it).",
      from: {},
      to: { couldNotResolve: true, path: '^@store/' },
    },
    {
      name: 'no-circular',
      severity: 'error',
      comment:
        'Circular imports make module load order fragile. Extract the shared piece. Cycles that ' +
        'pass only through `import type` are erased at compile time and are allowed.',
      from: {},
      to: { circular: true, viaOnly: { dependencyTypesNot: ['type-only'] } },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)(node_modules|dist|\\.next|\\.next-buildcheck|\\.turbo)/' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.base.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      extensions: ['.ts', '.tsx', '.js', '.mjs', '.cjs', '.json'],
    },
  },
};
