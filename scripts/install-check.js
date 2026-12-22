// Verfificam se as credenciais funcionam antes de registrar o editor.
import { JiraClient, jiraOptionsFromEnv } from "../src/jira.js";
import { XrayClient } from "../src/xray.js";

export async function verifyInstallAccess(env, fetchImpl = fetch) {
  const jira = new JiraClient({
    ...jiraOptionsFromEnv(env),
    fetchImpl,
  });
  await jira.request("myself");
  if (env.XRAY_WRITE_ENABLED !== "true") return;
  const xray = new XrayClient({
    baseUrl: env.XRAY_BASE_URL || undefined,
    clientId: env.XRAY_CLIENT_ID,
    clientSecret: env.XRAY_CLIENT_SECRET,
    fetchImpl,
  });
  await xray.authenticate();
}
