import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  addServer,
  cursorUserConfigPath,
  serverDefinition,
  vscodeUserConfigPath,
  writeServer,
} from "../scripts/mcp-config.js";

test("caminho do Cursor fica na pasta do usuário", () => {
  assert.equal(
    cursorUserConfigPath(path.join("C:", "Users", "qa")),
    path.join("C:", "Users", "qa", ".cursor", "mcp.json"),
  );
});

test("caminho do VS Code no Windows usa AppData", () => {
  assert.equal(
    vscodeUserConfigPath({
      platform: "win32",
      env: { APPDATA: path.join("C:", "Users", "qa", "AppData", "Roaming") },
      home: path.join("C:", "Users", "qa"),
    }),
    path.join(
      "C:",
      "Users",
      "qa",
      "AppData",
      "Roaming",
      "Code",
      "User",
      "mcp.json",
    ),
  );
});

test("definição do VS Code declara stdio e a do Cursor só o comando", () => {
  assert.deepEqual(serverDefinition("vscode", "node", "src/server.js"), {
    type: "stdio",
    command: "node",
    args: ["src/server.js"],
  });
  assert.deepEqual(serverDefinition("cursor", "node", "src/server.js"), {
    command: "node",
    args: ["src/server.js"],
  });
});

test("entrada existente é preservada e as outras permanecem", () => {
  const current = {
    mcpServers: {
      "QA-Assistent": { command: "antigo", args: ["velho.js"] },
      outro: { command: "outro" },
    },
  };
  const result = addServer(current, "mcpServers", {
    command: "novo",
    args: ["novo.js"],
  });
  assert.equal(result.created, false);
  assert.equal(result.config.mcpServers["QA-Assistent"].command, "antigo");
  assert.equal(result.config.mcpServers.outro.command, "outro");
});

test("grava o servidor sem apagar o que já estava no arquivo", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "mcp-config-"));
  const file = path.join(dir, "mcp.json");
  await writeServer(file, "mcpServers", { command: "outro" }, "outro");
  const created = await writeServer(file, "mcpServers", {
    command: "node",
    args: ["server.js"],
  });
  assert.equal(created.created, true);
  const again = await writeServer(file, "mcpServers", {
    command: "node",
    args: ["outro-caminho.js"],
  });
  assert.equal(again.created, false);
  const saved = JSON.parse(await readFile(file, "utf8"));
  assert.equal(saved.mcpServers.outro.command, "outro");
  assert.deepEqual(saved.mcpServers["QA-Assistent"].args, ["server.js"]);
});
