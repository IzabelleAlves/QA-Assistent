import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTestContext } from '../src/context.js';

const story = { key: 'QA-1', links: [{ key: 'OTHER-2' }], parent: null, labels: ['checkout'] };

test('leituras concorrentes limitadas preservam ordem e isolam falhas', async () => {
  let active = 0, peak = 0;
  const keys = Array.from({ length: 9 }, (_, i) => `QA-${i + 2}`);
  const client = { getIssue: async key => {
    if (key === 'QA-1') return { ...story, labels: [], links: keys.map(key => ({ key })) };
    active++; peak = Math.max(peak, active);
    await new Promise(resolve => setImmediate(resolve));
    active--;
    if (key === 'QA-4') throw new Error('403');
    return { key };
  } };
  const result = await buildTestContext(client, 'QA-1');
  assert.equal(peak, 4);
  assert.equal(active, 0);
  assert.deepEqual(result.related.map(r => r.issue.key), keys.filter(k => k !== 'QA-4'));
  assert.match(result.warnings.join(' '), /QA-4/);
});
test('contexto reúne vínculos e busca entre projetos sem restringir bugs por status', async () => {
  const client = {
    getIssue: async key => key === 'QA-1' ? story : { key, type: 'Bug', status: 'Done' },
    search: async jql => {
      assert.equal(jql, 'labels in ("checkout") ORDER BY updated DESC');
      return { issues: [story, { key: 'OTHER-2' }, { key: 'OTHER-3' }], truncated: false };
    },
  };
  const result = await buildTestContext(client, 'QA-1');
  assert.deepEqual(result.related.map(r => r.issue.key), ['OTHER-2', 'OTHER-3']);
});
test('falha de vínculo não inventa conteúdo e não impede contexto parcial', async () => {
  const client = { getIssue: async key => {
    if (key !== 'QA-1') throw new Error('403');
    return { ...story, labels: [] };
  } };
  const result = await buildTestContext(client, 'QA-1');
  assert.equal(result.related.length, 0);
  assert.match(result.warnings.join(' '), /Não foi possível/);
});
test('falha na história principal impede geração de contexto', async () => {
  await assert.rejects(buildTestContext({ getIssue: async () => { throw new Error('401'); } }, 'QA-1'), /401/);
});
test('limite de relações é respeitado e explícito', async () => {
  const client = { getIssue: async key => key === 'QA-1' ? { ...story, links: [{ key: 'QA-2' }, { key: 'QA-3' }] } : { key } };
  const result = await buildTestContext(client, 'QA-1', { maxRelated: 1 });
  assert.equal(result.related.length, 1);
  assert.match(result.warnings.join(' '), /limite/);
});
