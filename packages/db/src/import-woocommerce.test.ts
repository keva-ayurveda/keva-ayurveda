import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * End-to-end dry run of the CLI on the synthetic fixture. Always offline: --no-db and an empty
 * DATABASE_URL (dotenv never overrides a variable that is already set), so no test can write to
 * a database.
 */
const tsx = fileURLToPath(new URL('../node_modules/.bin/tsx', import.meta.url));
const cli = fileURLToPath(new URL('./import-woocommerce.ts', import.meta.url));
const fixture = fileURLToPath(new URL('./woocommerce/fixtures/store-api.json', import.meta.url));

function run(args: string[], cwd: string) {
  const r = spawnSync(tsx, [cli, ...args], {
    encoding: 'utf8',
    env: { ...process.env, DATABASE_URL: '', INIT_CWD: cwd },
    timeout: 60_000,
  });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

test('dry run from a saved snapshot writes the plan files and touches no database', () => {
  const dir = mkdtempSync(join(tmpdir(), 'woo-import-'));
  try {
    const r = run(['--from-file', fixture, '--out', 'plan', '--no-db'], dir);
    assert.equal(r.code, 0, r.err || r.out);
    assert.match(r.out, /Products: {4}6 create, 0 update, 0 unchanged, 3 not imported/);
    assert.match(r.out, /Dry run: nothing was written/);
    for (const f of ['plan.json', 'redirects.csv', 'stock-template.csv', 'summary.md', 'source.json']) {
      assert.ok(existsSync(join(dir, 'plan', f)), f);
    }
    const plan = JSON.parse(readFileSync(join(dir, 'plan', 'plan.json'), 'utf8'));
    assert.equal(plan.comparedWith, 'none');
    assert.equal(plan.status, 'draft');
    assert.equal(plan.totals.redirects, 32);
    assert.ok(plan.newVariantDefaults && typeof plan.newVariantDefaults.weightGrams === 'number');
    const csv = readFileSync(join(dir, 'plan', 'redirects.csv'), 'utf8').split('\n');
    assert.equal(csv[0], 'from,to,status');
    assert.ok(csv.includes('/product/neem-face-wash-2/,/products/neem-face-wash,301'));
    // The saved snapshot replays to the same plan.
    const again = run(['--from-file', join('plan', 'source.json'), '--out', 'plan2', '--no-db'], dir);
    assert.equal(again.code, 0, again.err);
    const plan2 = JSON.parse(readFileSync(join(dir, 'plan2', 'plan.json'), 'utf8'));
    assert.deepEqual(plan2.products, plan.products);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('usage errors exit 2 before reading anything', () => {
  const dir = tmpdir();
  const cases: [string[], RegExp][] = [
    [[], /exactly one of --url or --from-file/],
    [['--url', 'http://shop.example.com'], /must use https/],
    [['--url', 'https://user:pw@shop.example.com'], /credentials/],
    [['--url', 'https://shop.example.com', '--from-file', fixture], /exactly one/],
    [['--from-file', fixture, '--apply', '--no-db'], /cannot be combined with --no-db/],
    [['--from-file', fixture, '--status', 'live'], /--status must be draft or active/],
    [['--from-file', fixture, '--product-path', 'products/{handle}'], /--product-path must start/],
    [['--from-file', fixture, '--bogus'], /Unknown option/],
  ];
  for (const [args, message] of cases) {
    const r = run(args, dir);
    assert.equal(r.code, 2, `${args.join(' ')}: ${r.err}`);
    assert.match(r.err, message, args.join(' '));
  }
});
