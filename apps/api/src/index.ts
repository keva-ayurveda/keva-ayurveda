// Sentry first, then the server. ESM evaluates every static import of a module before its first line
// runs, so a plain `import './server'` here would load Fastify and Postgres before Sentry could wrap
// them. The dynamic import below runs only after instrument.ts has finished: Sentry's "deferred
// entrypoint" pattern. It needs no --import flag, so `tsx watch src/index.ts`, `pnpm start` and the
// Dockerfile stay as they are. Everything the API does lives in server.ts.
import './instrument';

await import('./server');
