import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// Static policy regression only: does not emulate the client scanner or OS.
const config = JSON.parse(readFileSync(new URL('../opencode.jsonc', import.meta.url), 'utf8'));
const codex = readFileSync(new URL('../.codex/config.toml', import.meta.url), 'utf8');
function decision(agent, action, resource) {
  let effect = 'ask';
  for (const rule of [...config.permissions, ...(config.agents[agent]?.permissions ?? [])]) {
    const match = (pattern, value) => new RegExp(`^${pattern.split('*')
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 'i').test(value);
    if (match(rule.action, action) && match(rule.resource, resource)) effect = rule.effect;
  }
  return effect;
}
test('checker permits only inspected tests and denies editing and restricted commands', () => {
  assert.equal(decision('checker', 'shell', 'npm run test:unit'), 'allow');
  assert.equal(decision('checker', 'edit', 'src/server.ts'), 'deny');
  for (const command of [
    'npm install', 'npm ci', 'npm run db:migrate', 'npm.cmd run db:migrate',
    'git commit', 'git push',
  ]) {
    assert.equal(decision('checker', 'shell', command), 'deny');
    assert.equal(decision('build', 'shell', command), 'ask');
  }
});
test('both roles deny credential reads and protected writes', () => {
  for (const agent of ['build', 'checker']) {
    for (const path of ['.env', 'nested/.env.local', 'auth.json', 'secret.pem', 'prisma/dev.db']) {
      assert.equal(decision(agent, 'read', path), 'deny');
    }
    assert.equal(decision(agent, 'read', '.env.example'), 'allow');
    for (const path of ['prisma/migrations/old/migration.sql', 'dist/server.js', 'node_modules/a.js']) {
      assert.equal(decision(agent, 'edit', path), 'deny');
    }
  }
  assert.equal(decision('build', 'edit', 'src/server.ts'), 'allow');
});

test('OpenCode protects additional local secrets and SQLite files', () => {
  const sensitivePaths = [
    'example/.git-credentials', 'example/.secrets/fixture.txt',
    'example/.ssh/fixture.txt', 'example/.aws/fixture.txt', 'example/.azure/fixture.txt',
    'example/.config/gcloud/fixture.txt', 'example/.docker/config.json',
    'prisma/fixture.db-wal', 'prisma/fixture.sqlite', 'prisma/fixture.sqlite3-shm',
  ];
  for (const agent of ['build', 'checker']) {
    for (const path of sensitivePaths) {
      assert.equal(decision(agent, 'read', path), 'deny', `${agent} read ${path}`);
      assert.equal(decision(agent, 'edit', path), 'deny', `${agent} edit ${path}`);
    }
    assert.equal(decision(agent, 'read', 'example/.env.example'), 'allow');
    assert.equal(decision(agent, 'shell', 'npm publish'), 'deny');
    assert.equal(decision(agent, 'shell', 'npm publish --dry-run'), 'deny');
    assert.equal(decision(agent, 'shell', 'npm.cmd publish'), 'deny');
    assert.equal(decision(agent, 'shell', 'npm.cmd publish --dry-run'), 'deny');
    for (const command of [
      'git status --short', 'npm run typecheck', 'npm.cmd run typecheck',
      'npm.cmd run test:integration',
    ]) {
      assert.equal(decision(agent, 'shell', command), 'allow', `${agent} run ${command}`);
    }
  }
  assert.equal(decision('build', 'edit', 'src/payment.db.ts'), 'allow');
});

test('Codex declares sensitive workspace denials for both roles', () => {
  for (const profile of ['pix-workspace', 'pix-checker']) {
    const header = `[permissions.${profile}.filesystem.":workspace_roots"]`;
    const section = codex.split(header)[1]?.split(/\r?\n\[/)[0];
    assert.ok(section, profile);
    for (const path of [
      '.env', '**/.env.local', '**/.env.*.local', '**/*.pem', '**/*.key',
      '**/auth.json', '**/credentials.json', '**/.git-credentials',
      'prisma/dev.db', '**/*.db', '**/*.db-*', '**/*.sqlite', '**/*.sqlite3',
    ]) {
      assert.ok(section.includes(`"${path}" = "deny"`), `${profile}: ${path}`);
    }
    assert.ok(!section.includes('".env.example" = "deny"'), profile);
  }
});

test('the standard combined test runs under the implementer policy', () => {
  const rules = readFileSync(new URL('../.codex/rules/default.rules', import.meta.url), 'utf8');
  for (const command of ['npm test', 'npm.cmd test']) {
    assert.equal(decision('build', 'shell', command), 'allow', command);
    assert.equal(decision('checker', 'shell', command), 'deny', command);
    assert.ok(rules.split(/\r?\n/).some((line) =>
      line.includes('not_match = [') && line.includes(`"${command}"`)), command);
  }
  assert.equal(decision('build', 'shell', 'npm.cmd test -- arbitrary-argument'), 'ask');
});

const agents = readFileSync(new URL('../AGENTS.md', import.meta.url), 'utf8');
const checker = readFileSync(new URL('../.agents/skills/checker/SKILL.md', import.meta.url), 'utf8');
const harness = readFileSync(new URL('../docs/harness.md', import.meta.url), 'utf8');
const referenceCases = harness.split(/\r?\n/).filter((line) => line.startsWith('| '));

test('unverified isolation permits an independent documentary review with read-only operations', () => {
  assert.match(agents, /If isolation cannot be verified, continue with documentary review/);
  assert.match(checker, /Use only read-only inspection of permitted files, Git metadata\s+and retained evidence/);
  assert.match(checker, /Record the missing or contradicted controls and their impact in the report/);
  assert.ok(referenceCases.some((row) => row.includes('Documentary review possible') &&
    row.includes('`OK`') && row.includes('applicable retained evidence')));
  for (const card of ['H-05', 'H-07']) {
    const text = readFileSync(new URL(`../docs/cards/${card}.md`, import.meta.url), 'utf8');
    assert.match(text, /Depends-on: \[\]/);
    assert.match(text, /parecer documental independente[\s\S]*?aceite humano final/);
  }
});

test('missing effective-control evidence leaves operational validation pending', () => {
  assert.match(agents, /Require verified effective isolation for operational checks and security\s+or permission criteria that depend on it/);
  assert.match(checker, /Do not run probes or tests in documentary review/);
  assert.match(checker, /approval_policy="never"/);
  assert.ok(referenceCases.some((row) => row.includes('Operational validation pending') &&
    row.includes('`NO EVIDENCE`') && row.includes('missing fixture')));
});

test('a proven technical failure stays FAIL in a mixed documentary report', () => {
  assert.match(checker, /\*\*FAIL\*\* when valid evidence contradicts the criterion/);
  assert.match(checker, /Preserve each criterion's verdict in a mixed report/);
  assert.ok(referenceCases.some((row) => row.includes('Proven technical failure') &&
    row.includes('`FAIL`') && row.includes('target behavior was exercised')));
});
