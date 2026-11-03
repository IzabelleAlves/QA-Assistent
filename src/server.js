import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { JiraClient, jiraOptionsFromEnv } from './jira.js';
import { createMcpServer } from './mcp.js';
import { publicationFromEnv } from './publication-runtime.js';
import { applyJiraEnv, readEnvFile } from './env-file.js';

const envPath = fileURLToPath(new URL('../.env', import.meta.url));

// Resolve .env pela localização do projeto, independentemente do cwd da IDE.
// Xray permanece o valor carregado na subida. Jira é relido a cada consulta.
try {
  loadEnvFile(envPath);
} catch (error) {
  if (error.code !== 'ENOENT') {
    console.error('Não foi possível carregar o arquivo .env local.');
    process.exit(1);
  }
}

function envForClient() {
  try {
    return applyJiraEnv({ ...process.env }, readEnvFile(envPath));
  } catch (error) {
    if (error.code === 'ENOENT') return process.env;
    throw new Error('Não foi possível carregar o arquivo .env local.');
  }
}

const getClient = () => new JiraClient(jiraOptionsFromEnv(envForClient()));
// A publicação lê o .env a cada chamada. O objeto gravado na subida ficava
// com o site antigo e a preparação respondia 404 mesmo com a história acessível.
const liveEnv = new Proxy({}, { get: (_target, key) => envForClient()[key] });
await createMcpServer(getClient, publicationFromEnv(liveEnv)).connect(new StdioServerTransport());
