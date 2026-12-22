// Confere as credenciais e devolve o vínculo de cobertura cujo texto é tests.
import { JiraClient, jiraOptionsFromEnv } from "../src/jira.js";
import { verifyInstallAccess } from "./install-check.js";
import { chooseCoverageLink } from "./install-layout.js";

try {
  await verifyInstallAccess(process.env);
  const jira = new JiraClient(jiraOptionsFromEnv(process.env));
  const body = await jira.request("issueLinkType");
  const types = Array.isArray(body?.issueLinkTypes) ? body.issueLinkTypes : [];
  console.log(JSON.stringify(chooseCoverageLink(types)));
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
