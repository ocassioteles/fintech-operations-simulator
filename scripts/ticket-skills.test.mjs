import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const skill = read('.agents/skills/to-tickets/SKILL.md');
const template = read('docs/cards/TEMPLATE.md');

// Static instruction checks, not model evaluations or runtime enforcement.
test('C1 functional vertical slices, not technical layers', () => {
  assert.match(skill, /comportamento funcional observável/);
  assert.match(skill, /Não divida exclusivamente por camada ou arquivo/);
});
test('C2 observable acceptance and required evidence', () => {
  assert.match(skill, /Dado\/Quando\/Então/);
  assert.match(template, /Numbered acceptance criteria/);
  assert.match(template, /Validation evidence/);
});
test('C3 pending dependencies prohibit execution', () => {
  assert.match(skill, /dependências aguardam `accepted` com evidência/);
  assert.match(template, /card with status `accepted` and supporting evidence/);
  assert.match(template, /Depends-on: \[\]/);
});
test('C4 undefined rules and absent approval prohibit readiness', () => {
  assert.match(skill, /Confira regras, contratos, seams e critérios/);
  assert.match(skill, /aprovação humana/);
  assert.match(skill, /Mantenha `proposed` quando faltar aprovação/);
  assert.doesNotMatch(skill + template, /\bREADY\b/);
});
test('C5 legacy states and dependency gates retained', () => {
  const escrow = read('docs/cards/ESC-01-criacao-retencao-consulta.md');
  assert.match(escrow, /Status\tAguardando pré-requisitos/);
  assert.match(escrow, /Dependências\tPRE-01 aprovado, gate liberado e cards corretivos bloqueantes concluídos/);
  assert.match(escrow, /Depends-on: \["PRE-01"\]/);
  assert.match(read('docs/cards/PRE-01-validacao-pre-requisitos.md'), /ESC-01 bloqueado/);
  assert.match(read('docs/cards/H-03.md'), /Status: checking/);
  assert.match(read('docs/cards/H-01.md'), /Status: implemented partially/);
  assert.match(read('docs/cards/H-02.md'), /Status: implemented partially/);
});

test('approved execution resumes from the first pending step and fixes in scope', () => {
  const agents = read('AGENTS.md');
  assert.match(agents, /authorizes implementation, routine tests and\s+in-scope corrections/);
  assert.match(agents, /without another scope\s+confirmation/);
  assert.match(agents, /execution command in the same message/);
  assert.match(agents, /reuse valid authorizations, checkpoints and evidence/);
  assert.match(agents, /Resume at the first pending mini-task or review step/);
  assert.match(agents, /Fix correctable failures autonomously and rerun affected checks/);
  assert.match(agents, /Continue any independent work within the card's\s+approved scope/);
});

test('review limitations preserve independence and acceptance stays explicit', () => {
  const agents = read('AGENTS.md');
  const checker = read('.agents/skills/checker/SKILL.md');
  assert.match(agents, /fresh,\s+separate context/);
  assert.match(checker, /fresh review context\s+that did not implement this change/);
  assert.match(agents, /reuse applicable evidence when a check is unavailable/);
  for (const verdict of ['OK', 'FAIL', 'NO EVIDENCE']) {
    assert.ok(checker.includes(`**${verdict}**`), verdict);
  }
  assert.match(agents, /audit\s+is required for critical changes, material risks or\s+explicit requests/);
  assert.match(agents, /The human owner accepts the card explicitly/);
  assert.match(agents, /require explicit human authorization for the\s+operation/);
  assert.doesNotMatch(template, /request independent Checker and separate audit/);
});
