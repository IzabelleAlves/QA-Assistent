import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

export const JIRA_ENV_KEYS = Object.freeze([
  'JIRA_BASE_URL', 'JIRA_SITE_URLS', 'JIRA_EMAIL', 'JIRA_API_TOKEN', 'JIRA_ACCEPTANCE_FIELD', 'JIRA_CLOUD_ID',
]);

export function readEnvFile(path) {
  return parseEnv(readFileSync(path, 'utf8'));
}

// O arquivo é a configuração Jira vigente. Chave presente, mesmo vazia, substitui o valor antigo do processo.
export function applyJiraEnv(env, fileEnv) {
  for (const key of JIRA_ENV_KEYS) {
    if (Object.hasOwn(fileEnv, key)) env[key] = fileEnv[key];
  }
  return env;
}
