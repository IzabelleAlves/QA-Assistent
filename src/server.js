import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { JiraClient } from './jira.js';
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
const getClient = () => new JiraClient({
  baseUrl: process.env.JIRA_BASE_URL, email: process.env.JIRA_EMAIL,
  token: process.env.JIRA_API_TOKEN, acceptanceField: process.env.JIRA_ACCEPTANCE_FIELD,
  cloudId: process.env.JIRA_CLOUD_ID,
});
await createMcpServer(getClient, publicationFromEnv()).connect(new StdioServerTransport());
