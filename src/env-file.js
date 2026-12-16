import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

export const JIRA_ENV_KEYS = Object.freeze([
  "JIRA_BASE_URL",
  "JIRA_SITE_URLS",
  "JIRA_EMAIL",
  "JIRA_API_TOKEN",
  "JIRA_ACCEPTANCE_FIELD",
  "JIRA_CLOUD_ID",
]);

// Lê um arquivo .env e devolve as variáveis como objeto.
export function readEnvFile(path) {
  return parseEnv(readFileSync(path, "utf8"));
}

// Copia só as variáveis do Jira do arquivo para o ambiente usado na consulta.
export function applyJiraEnv(env, fileEnv) {
  for (const key of JIRA_ENV_KEYS) {
    if (Object.hasOwn(fileEnv, key)) env[key] = fileEnv[key];
  }
  return env;
}
