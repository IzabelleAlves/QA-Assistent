import test from 'node:test';
import assert from 'node:assert/strict';
import { JiraClient, adfToText } from '../src/jira.js';

const config = { baseUrl: 'https://exemplo.atlassian.net', email: 'teste@example.com', token: 'fake-token' };
const response = data => ({ ok: true, json: async () => data });

test('ADF preserva separação de parágrafos e quebra de linha', () => {
  assert.equal(adfToText({ type: 'doc', content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Regra 1' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Regra 2' }, { type: 'hardBreak' }, { type: 'text', text: 'Detalhe' }] },
  ] }), 'Regra 1\nRegra 2\nDetalhe\n');
});

test('consulta inclui campo customizado e normaliza critérios', async () => {
  const client = new JiraClient({ ...config, acceptanceField: 'customfield_123', fetchImpl: async (url, init) => {
    assert.match(url, /issue\/QA-1\?fields=.*customfield_123/);
    assert.equal(init.redirect, 'error');
    return response({ key: 'QA-1', fields: { customfield_123: 'Aceitar cupom ativo' } });
  } });
  assert.equal((await client.getIssue('QA-1')).acceptanceCriteria, 'Aceitar cupom ativo');
});

test('busca percorre páginas, remove duplicatas e informa conclusão', async () => {
  let count = 0;
  const client = new JiraClient({ ...config, fetchImpl: async (url, init) => {
    assert.match(url, /search\/jql$/);
    const body = JSON.parse(init.body);
    count++;
    if (count === 1) return response({ issues: [{ key: 'QA-1' }], nextPageToken: 'pagina2', isLast: false });
    assert.equal(body.nextPageToken, 'pagina2');
    return response({ issues: [{ key: 'QA-1' }, { key: 'QA-2' }], isLast: true });
  } });
  const result = await client.search('project = QA');
  assert.deepEqual(result.issues.map(i => i.key), ['QA-1', 'QA-2']);
  assert.equal(result.truncated, false);
  assert.equal(result.pages, 2);
});

test('busca limitada nunca declara consulta exaustiva', async () => {
  const client = new JiraClient({ ...config, fetchImpl: async () => response({ issues: [], nextPageToken: 'mais', isLast: false }) });
  assert.equal((await client.search('project = QA', 1)).truncated, true);
});

test('rejeita destinos arbitrários, HTTP e chave malformada', async () => {
  for (const baseUrl of ['http://exemplo.atlassian.net', 'https://atlassian.net.evil.example', 'https://exemplo.atlassian.net/path']) {
    assert.throws(() => new JiraClient({ ...config, baseUrl }));
  }
  await assert.rejects(new JiraClient(config).getIssue('../myself'), /Chave inválida/);
});

test('erros de autenticação e limitação não expõem corpo ou token', async () => {
  for (const status of [401, 403, 404, 429, 500]) {
    const client = new JiraClient({ ...config, fetchImpl: async () => ({ ok: false, status, text: async () => 'fake-token dados privados' }) });
    await assert.rejects(client.getIssue('QA-1'), error => error.message.includes(String(status)) && !error.message.includes('fake-token'));
  }
});
