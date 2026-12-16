// Registra o servidor QA-Assistent no mcp.json do Cursor, sem gravar credenciais.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const dir = new URL("../.cursor/", import.meta.url);
const file = new URL("mcp.json", dir);
await mkdir(dir, { recursive: true });
let config = {};
try {
  config = JSON.parse(await readFile(file, "utf8"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
if (config.mcpServers?.["QA-Assistent"]) {
  console.log("Configuração QA-Assistent já existe; preservada.");
} else {
  config.mcpServers = {
    ...config.mcpServers,
    "QA-Assistent": {
      command: process.execPath,
      args: [fileURLToPath(new URL("../src/server.js", import.meta.url))],
    },
  };
  await writeFile(file, JSON.stringify(config, null, 2) + "\n");
  console.log("Configuração local do Cursor criada sem credenciais.");
}
