import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { removeServer } from "../scripts/mcp-config.js";
import {
  uninstallInstallation,
  updateInstallation,
} from "../scripts/maintenance.js";

test("remove só o QA-Assistent", () => {
  const result = removeServer(
    {
      mcpServers: {
        "QA-Assistent": { command: "node" },
        outro: { command: "outro" },
      },
    },
    "mcpServers",
  );
  assert.equal(result.removed, true);
  assert.equal(result.config.mcpServers.outro.command, "outro");
  assert.equal(result.config.mcpServers["QA-Assistent"], undefined);
});

test("atualização troca o servidor e preserva o .env", async () => {
  const source = await mkdtemp(path.join(tmpdir(), "qa-upd-src-"));
  const target = await mkdtemp(path.join(tmpdir(), "qa-upd-dst-"));
  const cursor = path.join(target, "cursor.json");
  await mkdir(path.join(source, "src"), { recursive: true });
  await mkdir(path.join(source, "prompts"), { recursive: true });
  await writeFile(path.join(source, "package.json"), "{}\n");
  await writeFile(path.join(source, "package-lock.json"), "{}\n");
  await writeFile(path.join(source, "src", "server.js"), "novo\n");
  await writeFile(path.join(source, "prompts", "gerar-cenarios.md"), "prompt\n");
  await writeFile(path.join(target, ".env"), "JIRA_API_TOKEN=segredo\n");
  await writeFile(
    cursor,
    JSON.stringify({
      mcpServers: {
        "QA-Assistent": { command: "antigo" },
        outro: { command: "outro" },
      },
    }),
  );
  let npmCalled = false;
  await updateInstallation({
    source,
    target,
    npm: async () => {
      npmCalled = true;
    },
    nodePath: "node",
    configs: [{ editor: "cursor", field: "mcpServers", file: cursor }],
  });
  assert.equal(npmCalled, true);
  assert.equal(await readFile(path.join(target, ".env"), "utf8"), "JIRA_API_TOKEN=segredo\n");
  assert.equal(await readFile(path.join(target, "src", "server.js"), "utf8"), "novo\n");
  const saved = JSON.parse(await readFile(cursor, "utf8"));
  assert.equal(saved.mcpServers.outro.command, "outro");
  assert.deepEqual(saved.mcpServers["QA-Assistent"].args, [
    path.join(target, "src", "server.js"),
  ]);
});

test("desinstalação apaga a pasta e só a entrada do servidor", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "qa-un-"));
  const target = path.join(root, "app");
  const cursor = path.join(root, "cursor.json");
  await mkdir(target, { recursive: true });
  await writeFile(path.join(target, ".env"), "segredo\n");
  await writeFile(
    cursor,
    JSON.stringify({ mcpServers: { "QA-Assistent": {}, outro: { command: "outro" } } }),
  );
  await uninstallInstallation({
    target,
    files: [{ file: cursor, field: "mcpServers" }],
  });
  await assert.rejects(readFile(path.join(target, ".env"), "utf8"));
  const saved = JSON.parse(await readFile(cursor, "utf8"));
  assert.equal(saved.mcpServers["QA-Assistent"], undefined);
  assert.equal(saved.mcpServers.outro.command, "outro");
});
