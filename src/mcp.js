import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { buildTestContext } from './context.js';

export function createMcpServer(getClient) {
  const server = new McpServer({ name: 'qa-jira-assistant', version: '0.1.0' });
  const keySchema = z.string().regex(/^[A-Z][A-Z0-9_]*-\d+$/);
  const annotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: true };
  const wrap = handler => async args => {
    try {
      const data = await handler(args);
      return { content: [{ type: 'text', text: JSON.stringify(data) }] };
    } catch (error) {
      // JiraClient sanitiza erros HTTP/rede. Não devolver stack ou configuração.
      const message = error instanceof SyntaxError ? 'Resposta ou configuração em formato inválido.' : error.message;
      return { isError: true, content: [{ type: 'text', text: message }] };
    }
  };
  server.registerTool('get_issue', {
    description: 'Consulta uma história/issue do Jira por chave. A descrição contém os critérios de aceitação. Somente leitura.',
    inputSchema: { key: keySchema }, annotations,
  }, wrap(({ key }) => getClient().getIssue(key)));
  server.registerTool('search_issues', {
    description: 'Busca JQL no site Jira com permissões do usuário. Retorna limites e truncamento; não representa todo o Jira.',
    inputSchema: { jql: z.string().min(1).max(4000), maxPages: z.number().int().min(1).max(5).default(2) }, annotations,
  }, wrap(({ jql, maxPages }) => getClient().search(jql, maxPages)));
  server.registerTool('build_test_context', {
    description: 'Antes de gerar cenários, recupera história, pai, vínculos e issues com rótulos compartilhados, inclusive bugs encontrados. Sem filtro de projeto/status. Respeite avisos e cite fontes.',
    inputSchema: { key: keySchema, maxRelated: z.number().int().min(1).max(30).default(12) }, annotations,
  }, wrap(({ key, maxRelated }) => buildTestContext(getClient(), key, { maxRelated })));
  return server;
}
