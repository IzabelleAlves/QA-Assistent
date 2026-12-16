// Registra o servidor QA-Assistent no mcp.json do VS Code, sem gravar credenciais.
// Padrão: configuração do usuário, disponível em qualquer janela.
// --project grava .vscode/mcp.json nesta pasta.
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  serverDefinition,
  vscodeUserConfigPath,
  writeServer,
} from "./mcp-config.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const project = process.argv.includes("--project");
const file = project
  ? path.join(root, ".vscode", "mcp.json")
  : vscodeUserConfigPath();
const entry = serverDefinition(
  "vscode",
  process.execPath,
  fileURLToPath(new URL("../src/server.js", import.meta.url)),
);
const { created } = await writeServer(file, "servers", entry);
console.log(
  created
    ? `Configuração do VS Code criada sem credenciais: ${file}`
    : `Configuração QA-Assistent já existe; preservada: ${file}`,
);
