import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

export function discoverTests(directory, kind) {
  const files = [];
  function visit(current) {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile() && entry.name.endsWith('.test.ts')) files.push(path);
    }
  }
  visit(join(directory, 'src'));
  return files.sort().filter((path) => {
    const name = relative(directory, path).replaceAll('\\', '/');
    const integration = /^(src\/http\/|src\/infra\/)/.test(name)
      || name.endsWith('.integration.test.ts');
    return kind === 'all' || (kind === 'integration' ? integration : !integration);
  });
}

export function childEnvironment(directory, source = process.env) {
  const allowed = new Set([
    'PATH', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'PATHEXT', 'TEMP', 'TMP', 'TMPDIR',
    'LOCALAPPDATA', 'APPDATA', 'USERPROFILE', 'HOME',
  ]);
  const env = Object.fromEntries(
    Object.entries(source).filter(([key]) => allowed.has(key.toUpperCase()))
  );
  return {
    ...env,
    NODE_ENV: 'test',
    DATABASE_URL: `file:${join(directory, 'test.db').replaceAll('\\', '/')}`,
    TSX_TSCONFIG_PATH: join(root, 'tsconfig.json'),
    PRISMA_HIDE_UPDATE_MESSAGE: '1',
    CHECKPOINT_DISABLE: '1',
  };
}

export function copyDatabaseInputs(source, destination) {
  mkdirSync(join(destination, 'migrations'), { recursive: true });
  copyFileSync(join(source, 'schema.prisma'), join(destination, 'schema.prisma'));
  copyFileSync(
    join(source, 'migrations', 'migration_lock.toml'),
    join(destination, 'migrations', 'migration_lock.toml')
  );
  for (const entry of readdirSync(join(source, 'migrations'), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const target = join(destination, 'migrations', entry.name);
    mkdirSync(target);
    copyFileSync(
      join(source, 'migrations', entry.name, 'migration.sql'),
      join(target, 'migration.sql')
    );
  }
}

function run(args, directory, env) {
  const isolation = fileURLToPath(new URL('./test-isolation.mjs', import.meta.url));
  const result = spawnSync(process.execPath, ['--import', pathToFileURL(isolation).href, ...args], {
    cwd: directory, env, stdio: 'inherit', timeout: 120_000, windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Gate failed (${result.signal ?? result.status})`);
}

export function main(mode) {
  if (!['unit', 'integration', 'all', 'coverage'].includes(mode)) {
    throw new Error('Usage: node scripts/test.mjs unit|integration|all|coverage');
  }
  const kind = mode === 'coverage' ? 'all' : mode;
  const files = discoverTests(root, kind);
  if (files.length === 0) throw new Error(`No ${kind} test files found`);
  // Owned path only: never accept a database or cleanup directory from the caller.
  const directory = mkdtempSync(join(tmpdir(), 'pix-harness-'));
  try {
    const env = childEnvironment(directory);
    if (kind !== 'unit') {
      // Give Prisma a package boundary so config discovery stays in the fixture.
      writeFileSync(join(directory, 'package.json'), '{}', { flag: 'wx' });
      copyDatabaseInputs(join(root, 'prisma'), directory);
      run([
        join(root, 'node_modules/prisma/build/index.js'),
        'migrate', 'deploy', '--schema', join(directory, 'schema.prisma'),
      ], directory, env);
    }
    const coverage = mode === 'coverage' ? [
      '--experimental-test-coverage',
      '--test-coverage-include=**/src/**',
      '--test-coverage-exclude=**/*.test.ts',
      '--test-coverage-exclude=**/node_modules/**',
    ] : [];
    run([
      ...coverage, '--import', import.meta.resolve('tsx'),
      '--test', '--test-concurrency=1', '--test-timeout=60000', ...files,
    ], directory, env);
  } finally {
    rmSync(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv[2]);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
