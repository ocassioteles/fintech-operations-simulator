import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const skill = (id) => read(`.agents/skills/${id}/SKILL.md`);

// Instruction regressions only; these are not model-behavior evaluations.
test('static C1: grilling gates questions by prerequisite and waits each round', () => {
  const text = skill('grilling');
  for (const pattern of [
    /pré-requisitos\s+estão resolvidos/, /nenhuma dependente/,
    /Q1, Q2/, /Aguarde a resposta humana/, /recalcule a fronteira/,
    /houver decisões abertas\/bloqueadas/, /obtenha confirmação\s+humana/,
  ]) assert.match(text, pattern);
});
test('static C2: domain modeling investigates facts and records confirmed terms', () => {
  assert.match(skill('grilling'), /Não pergunte ao usuário o que pode verificar/);
  const text = skill('domain-modeling');
  for (const pattern of [
    /glossário, contratos e símbolos/, /casos-limite/, /imediatamente/,
    /sem detalhes de implementação/, /Não invente|não invente/,
    /formato local existente/,
  ]) assert.match(text, pattern);
});
test('static C3: to-spec synthesizes, confirms seams and retains local templates', () => {
  const text = skill('to-spec');
  assert.match(text, /Não faça nova entrevista/);
  assert.match(text, /Produza já um rascunho/);
  assert.match(text, /seams existentes no nível mais alto possível/);
  assert.match(text, /usuário para confirmação/);
  assert.ok(existsSync(new URL('docs/cards/TEMPLATE.md', root)));
  for (const section of ['Problema', 'Solução', 'Histórias', 'Decisões técnicas', 'Contratos', 'Testes', 'Fora de escopo']) {
    assert.ok(text.includes(section), section);
  }
});
test('static C4: open decisions and missing validation block executable cards', () => {
  const text = skill('to-spec');
  assert.match(text, /mantenha status `proposed`/);
  assert.match(text, /Reserve `specified` para escopo e critérios definidos, após aprovação\s+humana explícita/);
  assert.match(text, /dependências de\s+execução que ainda estiverem pendentes/);
  assert.match(text, /`Execute CARD-ID`/);
});
test('static C5: ADR requires the conjunction of all three criteria', () => {
  const text = skill('domain-modeling');
  assert.match(text, /TODOS os três critérios/);
  for (const term of ['difícil de reverter', 'surpreendente sem contexto', 'trade-off real']) {
    assert.ok(text.includes(term), term);
  }
  assert.match(text, /Se faltar qualquer um, dispense ADR/);
  assert.ok(existsSync(new URL('docs/adr/TEMPLATE.md', root)));
});
test('static C6: explicit composition loads components rather than copying their rules', () => {
  for (const id of ['grill-with-docs', 'to-spec']) {
    const text = skill(id);
    assert.match(text, /disable-model-invocation: true/);
    assert.match(text, /opencode\/autoinvoke: false/);
    assert.match(read(`.agents/skills/${id}/agents/openai.yaml`), /allow_implicit_invocation: false/);
  }
  const wrapper = skill('grill-with-docs');
  for (const id of ['grilling', 'domain-modeling']) {
    assert.ok(wrapper.includes(`../${id}/SKILL.md`));
    assert.ok(existsSync(new URL(`.agents/skills/${id}/SKILL.md`, root)));
  }
  assert.ok(wrapper.split('\n').length < 30);
});
