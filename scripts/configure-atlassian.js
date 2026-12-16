// Aponta o MCP oficial da Atlassian no Cursor e no VS Code.
import { mkdir, readFile, writeFile } from "node:fs/promises";

// OAuth é feito pela IDE. Não copiar tokens Jira/Xray para este servidor.
const url = "https://mcp.atlassian.com/v2/mcp";
for (const [folder, field, entry] of [
  [".vscode", "servers", { type: "http", url }],
  [".cursor", "mcpServers", { url }],
]) {
  const dir = new URL(`../${folder}/`, import.meta.url);
  const file = new URL("mcp.json", dir);
  await mkdir(dir, { recursive: true });
  let config = {};
  try {
    config = JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (config[field]?.["atlassian-context"]) {
    console.log(
      `${folder}: atlassian-context já existe; configuração preservada.`,
    );
    continue;
  }
  config[field] = { ...config[field], "atlassian-context": entry };
  await writeFile(file, JSON.stringify(config, null, 2) + "\n");
  console.log(
    `${folder}: atlassian-context configurado. Inicie na IDE e autentique com a Atlassian.`,
  );
}
