import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { JiraClient, jiraOptionsFromEnv } from './jira.js';
import { createMcpServer } from './mcp.js';
import { publicationFromEnv } from './publication-runtime.js';

// Resolve .env pela localização do projeto, independentemente do cwd da IDE.
try {
  loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url)));
} catch (error) {
  if (error.code !== 'ENOENT') {
    console.error('Não foi possível carregar o arquivo .env local.');
    process.exit(1);
  }
}
const getClient = () => new JiraClient(jiraOptionsFromEnv());
await createMcpServer(getClient, publicationFromEnv()).connect(new StdioServerTransport());
