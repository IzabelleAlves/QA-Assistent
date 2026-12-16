// Registra o servidor QA-Assistent no mcp.json do Cursor, sem gravar credenciais.
// Padrão: configuração do usuário, disponível em qualquer janela.
// --project grava .cursor/mcp.json nesta pasta.
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  cursorUserConfigPath,
  serverDefinition,
  writeServer,
} from "./mcp-config.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const project = process.argv.includes("--project");
const file = project
  ? path.join(root, ".cursor", "mcp.json")
  : cursorUserConfigPath();
const entry = serverDefinition(
  "cursor",
  process.execPath,
  fileURLToPath(new URL("../src/server.js", import.meta.url)),
);
const { created } = await writeServer(file, "mcpServers", entry);
console.log(
  created
    ? `Configuração do Cursor criada sem credenciais: ${file}`
    : `Configuração QA-Assistent já existe; preservada: ${file}`,
);
