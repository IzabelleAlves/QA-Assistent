// Atualiza os arquivos instalados sem trocar o .env e remove a instalação do editor.
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { cursorUserConfigPath, deleteServer, readJson, serverDefinition, vscodeUserConfigPath, writeServer, SERVER_NAME } from "./mcp-config.js";
import { installDirectory } from "./install-layout.js";
import { copyRuntime } from "./install.js";

const editors = [
  ["cursor", "mcpServers", cursorUserConfigPath],
  ["vscode", "servers", () => vscodeUserConfigPath()],
];

export async function updateInstallation({
  source,
  target = installDirectory(),
  npm,
  nodePath = process.execPath,
  configs = editors.map(([editor, field, configPath]) => ({
    editor,
    field,
    file: configPath(),
  })),
} = {}) {
  const envFile = path.join(target, ".env");
  let envText;
  try {
    envText = await readFile(envFile, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new Error(
        `Não há instalação para atualizar. O .env não foi encontrado em ${target}.`,
      );
    }
    throw error;
  }
  await copyRuntime(source, target);
  if (npm) await npm(target);
  await writeFile(envFile, envText);
  const serverPath = path.join(target, "src", "server.js");
  const present = [];
  for (const item of configs) {
    const current = await readJson(item.file);
    if (current[item.field]?.[SERVER_NAME]) present.push(item);
  }
  const selected = present.length ? present : configs;
  const files = [];
  for (const item of selected) {
    await writeServer(
      item.file,
      item.field,
      serverDefinition(item.editor, nodePath, serverPath),
      SERVER_NAME,
      { replace: true },
    );
    files.push(item.file);
  }
  console.log(`Atualizado em ${target}`);
  return { target, files };
}

export async function uninstallInstallation({
  target = installDirectory(),
  files = editors.map(([, field, configPath]) => ({
    file: configPath(),
    field,
  })),
} = {}) {
  await rm(target, { recursive: true, force: true });
  const removed = [];
  for (const item of files) {
    const result = await deleteServer(item.file, item.field);
    if (result.removed) removed.push(item.file);
  }
  console.log(`Removido: ${target}`);
  return { target, removed };
}
