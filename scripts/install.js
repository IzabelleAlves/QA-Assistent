// Copia o servidor para uma pasta fixa, grava o .env e registra esse caminho no editor. Faz a instalação.
import { cp, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import {
  cursorUserConfigPath,
  serverDefinition,
  vscodeUserConfigPath,
  writeServer,
} from "./mcp-config.js";
import {
  RUNTIME_ENTRIES,
  installDirectory,
  argvFromInstallEnv,
  parseInstallArgs,
  renderEnv,
} from "./install-layout.js";
import { verifyInstallAccess } from "./install-check.js";

const root = fileURLToPath(new URL("..", import.meta.url));

export async function copyRuntime(source, target) {
  for (const entry of RUNTIME_ENTRIES) {
    await cp(path.join(source, entry), path.join(target, entry), {
      recursive: true,
    });
  }
}

function runNpmCi(target) {
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  return new Promise((resolve, reject) => {
    const child = spawn(npm, ["ci", "--ignore-scripts"], {
      cwd: target,
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`npm ci terminou com código ${code}.`));
    });
  });
}

const editorsOf = {
  cursor: ["cursor"],
  vscode: ["vscode"],
  both: ["cursor", "vscode"],
};

export async function install(argv, { source = root, fetchImpl = fetch } = {}) {
  const rendered = renderEnv(parseInstallArgs(argv));
  const env = parseEnv(rendered.text);
  await verifyInstallAccess(env, fetchImpl);
  const target = parseInstallArgs(argv).target || installDirectory();
  await copyRuntime(source, target);
  await runNpmCi(target);
  const envFile = path.join(target, ".env");
  await writeFile(envFile, rendered.text);
  const serverPath = path.join(target, "src", "server.js");
  const files = [];
  for (const editor of editorsOf[rendered.editor]) {
    const file =
      editor === "cursor" ? cursorUserConfigPath() : vscodeUserConfigPath();
    await writeServer(
      file,
      editor === "cursor" ? "mcpServers" : "servers",
      serverDefinition(editor, process.execPath, serverPath),
      undefined,
      { replace: true },
    );
    files.push(file);
  }
  console.log(`Instalado em ${target}`);
  for (const file of files) console.log(`Editor registrado: ${file}`);
  return { target, files };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const fromEnv = argv.includes("--from-env");
  const args = fromEnv
    ? argvFromInstallEnv(process.env).concat(argv.filter((item) => item !== "--from-env"))
    : argv;
  install(args).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
