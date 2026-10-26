import test from 'node:test';
import assert from 'node:assert/strict';
import { publicationConfirmationMessage, publicationReview } from '../src/publication-review.js';

test('revisão legível preserva destino, passos, fontes e todas as linhas sem JSON interno', () => {
  const message = publicationReview({ id: 'uuid-interno', hash: 'hash-interno', target: { jiraSite: 'https://example.atlassian.net', xraySite: 'https://xray.cloud.getxray.app', identity: 'identidade-interna', extraFields: { priority: { name: 'High' } } },
    draft: { storyKey: 'QA-1', projectKey: 'QA', tests: [{ id: 'CT-1', title: 'Relatórios', destination: { mode: 'existing', issueKey: 'QA-2' }, preconditions: 'Usuário autenticado', notes: 'Esclarecido pelo PO', criteria: ['CA-1'], sources: ['QA-1'], steps: [{ action: 'Abrir ${relatorio}', data: '', expectedResult: 'Tela aberta' }], dataset: { parameters: ['relatorio'], rows: [['Lista A'], ['Lista B']] } }] },
    existing: { 'CT-1': { title: 'Título anterior', steps: [{ action: 'Entrar', data: 'Usuário', result: 'Sessão iniciada' }] } },
  });
  for (const value of ['QA-1', 'QA-2', 'CA-1', 'Esclarecido pelo PO', 'Sessão iniciada', 'Tela aberta', 'Lista A', 'Lista B', 'priority / name: High']) assert.ok(message.includes(value));
  for (const value of ['uuid-interno', 'hash-interno', 'identidade-interna', '"expectedResult"', '"destination"']) assert.ok(!message.includes(value));
});

test('formulário de publicação resume casos e omite passos, notas e dataset', () => {
  const tests = Array.from({ length: 10 }, (_, i) => ({
    id: `CT-${i + 1}`, title: `Caso ${i + 1}`, destination: { mode: 'create' },
    notes: 'nota longa que não deve aparecer no formulário',
    steps: [{ action: `Ação secreta ${i}`, data: 'dado secreto', expectedResult: 'resultado secreto' }],
    dataset: { parameters: ['relatorio'], rows: [['Lista secreta']] },
  }));
  tests[0].destination = { mode: 'existing', issueKey: 'QA-9' };
  const message = publicationConfirmationMessage({
    draft: { storyKey: 'QA-1', projectKey: 'QA', tests },
    target: { testRelationLabel: 'tests' },
  });
  assert.match(message, /QA-1/);
  assert.match(message, /QA-9/);
  assert.match(message, /CT-1/);
  assert.match(message, /CT-8/);
  assert.match(message, /e mais 2 caso/);
  assert.doesNotMatch(message, /CT-9|Ação secreta|dado secreto|resultado secreto|nota longa|Lista secreta/);
  assert.ok(message.length < 1200);
});
