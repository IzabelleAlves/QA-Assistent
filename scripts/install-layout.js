// Define a pasta de instalação, os arquivos de execução e o .env gravado pelo script. O que vai ser instalado.
import path from "node:path";
import os from "node:os";
import { siteOrigin } from "../src/jira.js";

export const RUNTIME_ENTRIES = [
  "package.json",
  "package-lock.json",
  "src",
  "prompts",
];

const FLAGS = {
  "--jira-url": "jiraUrl",
  "--jira-email": "jiraEmail",
  "--jira-token": "jiraToken",
  "--xray-client-id": "xrayClientId",
  "--xray-client-secret": "xrayClientSecret",
  "--xray-write": "xrayWrite",
  "--xray-link-type-id": "linkTypeId",
  "--xray-relation": "relation",
  "--xray-relation-label": "relationLabel",
  "--xray-base-url": "xrayBaseUrl",
  "--xray-extra-fields": "extraFields",
  "--editor": "editor",
  "--target": "target",
};

export function installDirectory({
  platform = process.platform,
  env = process.env,
  home = os.homedir(),
} = {}) {
  if (platform === "win32") {
    const local = env.LOCALAPPDATA || path.join(home, "AppData", "Local");
    return path.join(local, "AssistenteDeQA");
  }
  const data = env.XDG_DATA_HOME || path.join(home, ".local", "share");
  return path.join(data, "AssistenteDeQA");
}

export const INSTALL_ENV_FLAGS = {
  QA_INSTALL_JIRA_URL: "--jira-url",
  QA_INSTALL_JIRA_EMAIL: "--jira-email",
  QA_INSTALL_JIRA_TOKEN: "--jira-token",
  QA_INSTALL_XRAY_CLIENT_ID: "--xray-client-id",
  QA_INSTALL_XRAY_CLIENT_SECRET: "--xray-client-secret",
  QA_INSTALL_XRAY_WRITE: "--xray-write",
  QA_INSTALL_LINK_TYPE_ID: "--xray-link-type-id",
  QA_INSTALL_RELATION: "--xray-relation",
  QA_INSTALL_RELATION_LABEL: "--xray-relation-label",
  QA_INSTALL_XRAY_BASE_URL: "--xray-base-url",
  QA_INSTALL_EXTRA_FIELDS: "--xray-extra-fields",
  QA_INSTALL_EDITOR: "--editor",
  QA_INSTALL_TARGET: "--target",
};

// A janela passa os campos por variável de ambiente do processo, não pela linha de comando.
export function argvFromInstallEnv(env) {
  const argv = [];
  for (const [key, flag] of Object.entries(INSTALL_ENV_FLAGS)) {
    const value = env[key];
    if (value == null || value === "") continue;
    argv.push(flag, value);
  }
  return argv;
}

export function parseInstallArgs(argv) {
  const values = {};
  for (let index = 0; index < argv.length; index += 1) {
    const name = FLAGS[argv[index]];
    if (!name) {
      throw new Error(`Argumento não reconhecido: ${argv[index]}`);
    }
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) {
      throw new Error(`Informe o valor de ${argv[index]}.`);
    }
    values[name] = value;
    index += 1;
  }
  return values;
}

// Escolhe o vínculo em que um dos lados se chama tests. A direção é a desse lado.
export function chooseCoverageLink(types) {
  const list = Array.isArray(types) ? types : [];
  const matches = list.filter(
    (type) =>
      String(type?.outward ?? "").toLowerCase() === "tests" ||
      String(type?.inward ?? "").toLowerCase() === "tests",
  );
  const chosen =
    matches.find((type) => /test/i.test(String(type?.name ?? ""))) ??
    matches[0] ??
    null;
  if (!chosen?.id) return null;
  const direction =
    String(chosen.outward ?? "").toLowerCase() === "tests" ? "outward" : "inward";
  return {
    id: String(chosen.id),
    direction,
    name: String(chosen.name ?? ""),
    label: direction === "outward" ? String(chosen.outward) : String(chosen.inward),
  };
}

function envLine(key, value) {
  return `${key}=${JSON.stringify(value)}`;
}

// Monta o .env da instalação. Não inclui comentários com segredo.
export function renderEnv(values) {
  const write = values.xrayWrite ?? "true";
  if (!["true", "false"].includes(write)) {
    throw new Error("Informe --xray-write como true ou false.");
  }
  let jiraUrl;
  try {
    jiraUrl = siteOrigin(values.jiraUrl ?? "");
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(
        "Informe --jira-url com a origem HTTPS do site, como https://seu-site.atlassian.net.",
      );
    }
    throw error;
  }
  if (!values.jiraEmail?.trim() || !values.jiraToken) {
    throw new Error("Informe --jira-email e --jira-token.");
  }
  if (write === "true" && (!values.xrayClientId || !values.xrayClientSecret)) {
    throw new Error(
      "Informe --xray-client-id e --xray-client-secret, ou use --xray-write false.",
    );
  }
  const relation = values.relation ?? "outward";
  if (!["outward", "inward"].includes(relation)) {
    throw new Error("Informe --xray-relation como outward ou inward.");
  }
  const extra = values.extraFields ?? "{}";
  try {
    const parsed = JSON.parse(extra);
    if (!parsed || Array.isArray(parsed) || typeof parsed !== "object") {
      throw new Error("objeto");
    }
  } catch {
    throw new Error("--xray-extra-fields deve ser um objeto JSON.");
  }
  const editor = values.editor ?? "both";
  if (!["cursor", "vscode", "both"].includes(editor)) {
    throw new Error("Informe --editor como cursor, vscode ou both.");
  }
  const lines = [
    envLine("JIRA_BASE_URL", jiraUrl),
    envLine("JIRA_EMAIL", values.jiraEmail.trim()),
    envLine("JIRA_API_TOKEN", values.jiraToken),
    envLine("XRAY_CLIENT_ID", values.xrayClientId ?? ""),
    envLine("XRAY_CLIENT_SECRET", values.xrayClientSecret ?? ""),
    envLine("XRAY_WRITE_ENABLED", write),
    envLine("XRAY_LINK_TYPE_ID", values.linkTypeId ?? ""),
    envLine("XRAY_TEST_RELATION", relation),
    envLine("XRAY_TEST_RELATION_LABEL", values.relationLabel ?? "tests"),
    envLine(
      "XRAY_BASE_URL",
      values.xrayBaseUrl ?? "https://xray.cloud.getxray.app",
    ),
    envLine("XRAY_EXTRA_FIELDS_JSON", extra),
  ];
  return { editor, text: `${lines.join("\n")}\n` };
}
