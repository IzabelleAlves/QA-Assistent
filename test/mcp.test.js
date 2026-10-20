import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { fileURLToPath } from 'node:url';
import { createMcpServer } from '../src/mcp.js';

test('cliente MCP lista ferramentas, consulta contexto e recebe erros estruturados', async () => {
  const server = createMcpServer(() => ({
    getIssue: async key => {
      if (key === 'QA-404') throw new Error('Jira HTTP 404.');
      return { key, description: 'Critério: cupom expirado deve ser rejeitado.', links: [], labels: [] };
    },
    search: async () => ({ issues: [], truncated: false }),
  }));
  const client = new Client({ name: 'test', version: '1' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    const list = await client.listTools();
    assert.deepEqual(list.tools.map(t => t.name).sort(), ['build_test_context', 'get_issue', 'search_issues']);
    const result = await client.callTool({ name: 'build_test_context', arguments: { key: 'QA-1' } });
    assert.equal(JSON.parse(result.content[0].text).story.key, 'QA-1');
    assert.equal((await client.callTool({ name: 'get_issue', arguments: { key: 'QA-404' } })).isError, true);
    assert.equal((await client.callTool({ name: 'get_issue', arguments: { key: '../secret' } })).isError, true);
  } finally {
    await client.close();
    await server.close();
  }
});

test('servidor inicia por stdio e anuncia ferramentas sem consultar Jira', { timeout: 15000 }, async () => {
  const client = new Client({ name: 'stdio-smoke-test', version: '1' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../src/server.js', import.meta.url))],
    stderr: 'pipe',
  });
  try {
    await client.connect(transport);
    assert.equal((await client.listTools()).tools.length, 3);
  } finally {
    await client.close();
    await transport.close();
  }
});
