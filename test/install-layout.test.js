import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseEnv } from "node:util";
import {
  argvFromInstallEnv,
  installDirectory,
  chooseCoverageLink,
  parseInstallArgs,
  renderEnv,
} from "../scripts/install-layout.js";
import { copyRuntime } from "../scripts/install.js";
import { upsertServer, writeServer } from "../scripts/mcp-config.js";

const required = [
  "--jira-url",
  "https://equipe.atlassian.net",
  "--jira-email",
  "qa@example.com",
  "--jira-token",
  "token #1",
  "--xray-client-id",
  "id",
  "--xray-client-secret",
  "segredo",
];

test("pasta padrão no Windows fica em LocalAppData", () => {
  assert.equal(
    installDirectory({
      platform: "win32",
      env: { LOCALAPPDATA: path.join("C:", "Users", "qa", "AppData", "Local") },
      home: path.join("C:", "Users", "qa"),
    }),
    path.join("C:", "Users", "qa", "AppData", "Local", "AssistenteDeQA"),
  );
});

test("variáveis da janela viram os mesmos argumentos e valor vazio fica de fora", () => {
  assert.deepEqual(
    argvFromInstallEnv({
      QA_INSTALL_JIRA_URL: "https://equipe.atlassian.net",
      QA_INSTALL_JIRA_TOKEN: "token",
      QA_INSTALL_XRAY_WRITE: "",
    }),
    ["--jira-url", "https://equipe.atlassian.net", "--jira-token", "token"],
  );
});

test("escolhe o vínculo tests e a direção desse lado", () => {
  assert.deepEqual(
    chooseCoverageLink([
      { id: "10000", name: "Blocks", outward: "blocks", inward: "is blocked by" },
      { id: "10108", name: "Test", outward: "tests", inward: "is tested by" },
    ]),
    { id: "10108", direction: "outward", name: "Test", label: "tests" },
  );
  assert.equal(
    chooseCoverageLink([{ id: "50", name: "Cobertura", outward: "tested by", inward: "tests" }]).direction,
    "inward",
  );
  assert.equal(chooseCoverageLink([]), null);
});

test("argumento desconhecido e valor ausente falham sem usar o segredo", () => {
  assert.throws(() => parseInstallArgs(["--outra"]), /não reconhecido/);
  assert.throws(
    () => parseInstallArgs(["--jira-token"]),
    /Informe o valor de --jira-token/,
  );
});

test("o .env gravado relê os parâmetros e exige o Xray quando a publicação está ligada", () => {
  const text = renderEnv(parseInstallArgs(required)).text;
  const env = parseEnv(text);
  assert.equal(env.JIRA_BASE_URL, "https://equipe.atlassian.net");
  assert.equal(env.JIRA_API_TOKEN, "token #1");
  assert.equal(env.XRAY_WRITE_ENABLED, "true");
  assert.equal(env.XRAY_TEST_RELATION, "outward");
  assert.throws(
    () =>
      renderEnv(
        parseInstallArgs([
          "--jira-url",
          "https://equipe.atlassian.net",
          "--jira-email",
          "qa@example.com",
          "--jira-token",
          "token",
          "--xray-write",
          "true",
        ]),
      ),
    /xray-client-id/,
  );
});

test("publicação desligada aceita Xray vazio", () => {
  const env = parseEnv(
    renderEnv(
      parseInstallArgs([
        "--jira-url",
        "https://equipe.atlassian.net",
        "--jira-email",
        " qa@example.com ",
        "--jira-token",
        "token",
        "--xray-write",
        "false",
      ]),
    ).text,
  );
  assert.equal(env.JIRA_BASE_URL, "https://equipe.atlassian.net");
  assert.equal(env.JIRA_EMAIL, "qa@example.com");
  assert.equal(env.XRAY_CLIENT_SECRET, "");
  assert.equal(env.XRAY_WRITE_ENABLED, "false");
});

test("a cópia leva o servidor e o prompt, e o registro troca só o QA-Assistent", async () => {
  const source = await mkdtemp(path.join(tmpdir(), "qa-src-"));
  const target = await mkdtemp(path.join(tmpdir(), "qa-dst-"));
  await mkdir(path.join(source, "src"), { recursive: true });
  await mkdir(path.join(source, "prompts"), { recursive: true });
  await writeFile(path.join(source, "package.json"), "{}\n");
  await writeFile(path.join(source, "package-lock.json"), "{}\n");
  await writeFile(path.join(source, "src", "server.js"), "servidor\n");
  await writeFile(path.join(source, "prompts", "gerar-cenarios.md"), "prompt\n");
  await writeFile(path.join(source, ".env"), "SEGREDO=1\n");
  await copyRuntime(source, target);
  assert.equal(
    await readFile(path.join(target, "src", "server.js"), "utf8"),
    "servidor\n",
  );
  assert.equal(
    await readFile(path.join(target, "prompts", "gerar-cenarios.md"), "utf8"),
    "prompt\n",
  );
  await assert.rejects(readFile(path.join(target, ".env"), "utf8"));

  const dir = await mkdtemp(path.join(tmpdir(), "mcp-install-"));
  const file = path.join(dir, "mcp.json");
  await writeServer(file, "mcpServers", { command: "outro" }, "outro");
  await writeServer(
    file,
    "mcpServers",
    { command: "node", args: ["repo/src/server.js"] },
  );
  await writeServer(
    file,
    "mcpServers",
    { command: "node", args: ["instalado/src/server.js"] },
    undefined,
    { replace: true },
  );
  const saved = JSON.parse(await readFile(file, "utf8"));
  assert.deepEqual(saved.mcpServers["QA-Assistent"].args, [
    "instalado/src/server.js",
  ]);
  assert.equal(saved.mcpServers.outro.command, "outro");
  assert.equal(
    upsertServer({}, "servers", { command: "node" }).created,
    true,
  );
});
