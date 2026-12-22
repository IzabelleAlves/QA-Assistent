import test from "node:test";
import assert from "node:assert/strict";
import { verifyInstallAccess } from "../scripts/install-check.js";

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

const env = {
  JIRA_BASE_URL: "https://equipe.atlassian.net",
  JIRA_EMAIL: "qa@example.com",
  JIRA_API_TOKEN: "token-secreto",
  JIRA_SITE_URLS: "",
  JIRA_ACCEPTANCE_FIELD: "",
  JIRA_CLOUD_ID: "",
  XRAY_CLIENT_ID: "id",
  XRAY_CLIENT_SECRET: "segredo",
  XRAY_WRITE_ENABLED: "true",
  XRAY_BASE_URL: "https://xray.cloud.getxray.app",
};

test("consulta o Jira e autentica no Xray sem enviar o token na mensagem de erro", async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push(String(url));
    if (options.body) assert.equal(options.body.includes("token-secreto"), false);
    if (String(url).includes("atlassian.net")) return jsonResponse(200, { accountId: "1" });
    return jsonResponse(200, "bearer-do-xray");
  };
  await verifyInstallAccess(env, fetchImpl);
  assert.equal(calls.some((url) => url.endsWith("/rest/api/3/myself")), true);
  assert.equal(calls.some((url) => url.endsWith("/api/v2/authenticate")), true);
});

test("credencial recusada para a instalação e não chega ao Xray", async () => {
  let xray = false;
  const fetchImpl = async (url) => {
    if (String(url).includes("xray")) xray = true;
    return jsonResponse(401, {});
  };
  await assert.rejects(
    verifyInstallAccess(env, fetchImpl),
    (error) => {
      assert.match(error.message, /HTTP 401/);
      assert.equal(error.message.includes("token-secreto"), false);
      return true;
    },
  );
  assert.equal(xray, false);
});

test("publicação desligada não chama o Xray", async () => {
  let xray = false;
  const fetchImpl = async (url) => {
    if (String(url).includes("xray")) xray = true;
    return jsonResponse(200, { accountId: "1" });
  };
  await verifyInstallAccess({ ...env, XRAY_WRITE_ENABLED: "false" }, fetchImpl);
  assert.equal(xray, false);
});
