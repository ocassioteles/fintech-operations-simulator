import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { childEnvironment, copyDatabaseInputs, discoverTests, main } from './test.mjs';
import { isEnvironmentFile } from './test-isolation.mjs';
import fs from 'node:fs';

function fixture(run) {
  const directory = mkdtempSync(join(tmpdir(), 'pix-harness-fixture-'));
  try { run(directory); } finally { rmSync(directory, { recursive: true, force: true }); }
}

test('discovers existing conventions and separates integration without shell globs', () => {
  fixture((directory) => {
    for (const name of [
      'src/domain/payment.test.ts', 'src/application/create-payment.test.ts',
      'src/application/race.integration.test.ts', 'src/http/routes/payment.test.ts',
      'src/infra/database/repository.test.ts', 'src/domain/payment.ts',
    ]) {
      const path = join(directory, name);
      mkdirSync(join(path, '..'), { recursive: true });
      writeFileSync(path, '');
    }
    assert.equal(discoverTests(directory, 'unit').length, 2);
    assert.equal(discoverTests(directory, 'integration').length, 3);
    assert.equal(discoverTests(directory, 'all').length, 5);
  });
});

test('child environment cannot inherit development URL, credentials or Node injection', () => {
  fixture((directory) => {
    const env = childEnvironment(directory, {
      Path: 'synthetic-path', SystemRoot: 'synthetic-root',
      DATABASE_URL: 'file:do-not-use.db', NODE_OPTIONS: '--require=untrusted',
      NODE_V8_COVERAGE: 'unexpected-output', AWS_SECRET_ACCESS_KEY: 'synthetic',
      NPM_TOKEN: 'synthetic', NODE_ENV: 'production',
    });
    assert.equal(env.Path, 'synthetic-path');
    assert.equal(env.SystemRoot, 'synthetic-root');
    assert.equal(env.NODE_ENV, 'test');
    assert.match(env.DATABASE_URL, /^file:.*\/test\.db$/);
    assert.ok(!env.DATABASE_URL.includes('do-not-use'));
    for (const key of ['NODE_OPTIONS', 'NODE_V8_COVERAGE', 'AWS_SECRET_ACCESS_KEY', 'NPM_TOKEN']) {
      assert.equal(env[key], undefined);
    }
  });
});

test('copies only schema and migration inputs, not unrelated files', () => {
  fixture((directory) => {
    const source = join(directory, 'source');
    const destination = join(directory, 'destination');
    mkdirSync(join(source, 'migrations', '0001_init'), { recursive: true });
    writeFileSync(join(source, 'schema.prisma'), 'synthetic schema');
    writeFileSync(join(source, 'unexpected.txt'), 'not an input');
    writeFileSync(join(source, 'migrations', 'migration_lock.toml'), 'provider = "sqlite"');
    writeFileSync(join(source, 'migrations', '0001_init', 'migration.sql'), 'SELECT 1;');
    copyDatabaseInputs(source, destination);
    assert.deepEqual(readdirSync(destination).sort(), ['migrations', 'schema.prisma']);
    assert.deepEqual(readdirSync(join(destination, 'migrations')).sort(), [
      '0001_init', 'migration_lock.toml',
    ]);
  });
});

test('rejects an unknown mode before running tools or creating a database', () => {
  assert.throws(() => main('development'), /Usage:/);
});

test('test-only guard blocks dotenv paths before filesystem reads', async () => {
  assert.equal(isEnvironmentFile('/synthetic/.env'), true);
  assert.equal(isEnvironmentFile('/synthetic/.env.test'), true);
  assert.equal(isEnvironmentFile('/synthetic/.env.example'), false);
  assert.equal(isEnvironmentFile('/synthetic/schema.prisma'), false);
  assert.equal(isEnvironmentFile('C:\\synthetic\\.ENV.local'), true);
  fixture((directory) => {
    const path = join(directory, '.env');
    writeFileSync(path, 'synthetic non-credential fixture');
    assert.equal(fs.existsSync(path), false);
    assert.throws(() => fs.readFileSync(path), /Environment-file loading disabled/);
  });
  assert.equal(fs.existsSync('/synthetic/.env'), false);
  assert.throws(() => fs.readFileSync('/synthetic/.env'), { code: 'ENOENT' });
  assert.throws(() => fs.openSync('/synthetic/.env', 'r'), { code: 'ENOENT' });
  await assert.rejects(fs.promises.readFile('/synthetic/.env'), /Environment-file loading disabled/);
  await assert.rejects(fs.promises.open('/synthetic/.env', 'r'), /Environment-file loading disabled/);
  await new Promise((resolve) => fs.readFile('/synthetic/.env', (error) => {
    assert.equal(error.code, 'ENOENT');
    resolve();
  }));
});
