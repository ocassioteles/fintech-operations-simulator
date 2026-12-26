import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const skill = () => read('.agents/skills/diagnosing-bugs/SKILL.md');
const hitl = () => read('.agents/skills/diagnosing-bugs/scripts/hitl-loop.template.sh');

// Text-contract regression tests; not model-behavior or payment tests.
test('C1 no executed exact-symptom loop blocks diagnosis', () => {
  assert.match(skill(), /Sem comando executado.*bloqueio/);
  assert.match(skill(), /sintoma exato/);
  assert.match(skill(), /falhas\/tentativas/);
});
test('C2 ranked falsifiable hypotheses and isolated investigation', () => {
  assert.match(skill(), /3–5 hipóteses ranqueadas e falsificáveis/);
  assert.match(skill(), /antes de testá-las/);
  assert.match(skill(), /uma variável por vez/);
  assert.match(skill(), /baseline antes/);
});
test('C3 real RED, minimal GREEN, original scenario and regressions', () => {
  assert.match(skill(), /RED real/);
  assert.match(skill(), /GREEN/);
  assert.match(skill(), /cenário original.*regressões/);
  assert.match(read('docs/cards/TEMPLATE.md'), /RED.*GREEN/);
  assert.match(read('.agents/skills/checker/SKILL.md'), /RED.*GREEN/);
});
test('C4 HITL last resort, closed observations and no secret capture', () => {
  assert.match(skill(), /último recurso/);
  const text = hitl();
  assert.match(text, /step\(\)/);
  assert.match(text, /capture\(\)/);
  assert.match(text, /<REDACTED>/);
  assert.match(text, /case "\$answer" in/);
  assert.match(text, /REPRODUCED=%s/);
  const unsafeCommand = /^[ \t]*(?:set[ \t]+-x\b|curl\b|printenv\b|env[ \t]*>|ERROR_MSG=)/m;
  assert.doesNotMatch(text, unsafeCommand);
  // Negative controls: reject commands, not the warning comment forbidding them.
  assert.match('set -x\n', unsafeCommand);
  assert.match('  curl example.invalid\n', unsafeCommand);
  assert.doesNotMatch('# Nao use set -x.\n', unsafeCommand);
});
test('C5 owned temporary instrumentation must be removed and checked', () => {
  assert.match(skill(), /\[DEBUG-ID\]/);
  assert.match(skill(), /remova somente.*instrumentação/);
  assert.match(skill(), /verifique.*ausência/);
  assert.match(skill(), /Nunca declare correção sem evidências/);
});
