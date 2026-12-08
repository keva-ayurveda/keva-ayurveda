/** Describes where a DATABASE_URL points, without the user, password or query string. */
export function describeTarget(databaseUrl: string): string {
  let u: URL;
  try {
    u = new URL(databaseUrl);
  } catch {
    return 'unreadable DATABASE_URL';
  }
  const name = decodeURIComponent(u.pathname.replace(/^\//, '')) || '(no database name)';
  return `host ${u.hostname}${u.port ? `:${u.port}` : ''}, database ${name}`;
}
