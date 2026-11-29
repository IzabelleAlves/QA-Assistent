import test from "node:test";
import assert from "node:assert/strict";
import { applyJiraEnv } from "../src/env-file.js";

test("arquivo atual substitui site, token e cloud id já carregados", () => {
  const env = {
    JIRA_BASE_URL: "https://velho.atlassian.net",
    JIRA_CLOUD_ID: "cloud-antigo",
    JIRA_API_TOKEN: "token-antigo",
    JIRA_EMAIL: "antiga@example.com",
  };
  applyJiraEnv(env, {
    JIRA_BASE_URL: "https://lab.exemplo.atlassian.net",
    JIRA_API_TOKEN: "token-novo",
    JIRA_CLOUD_ID: "",
  });
  assert.equal(env.JIRA_BASE_URL, "https://lab.exemplo.atlassian.net");
  assert.equal(env.JIRA_API_TOKEN, "token-novo");
  assert.equal(env.JIRA_CLOUD_ID, "");
  assert.equal(env.JIRA_EMAIL, "antiga@example.com");
});

test("chave ausente no arquivo preserva o valor do processo", () => {
  const env = { JIRA_EMAIL: "conta@example.com", OUTRA: "mantém" };
  applyJiraEnv(env, {});
  assert.equal(env.JIRA_EMAIL, "conta@example.com");
  assert.equal(env.OUTRA, "mantém");
});
