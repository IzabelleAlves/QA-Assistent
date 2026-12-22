// Escolhe o Node usado pelo servidor instalado.
import path from "node:path";

export function nodeMajor(version) {
  const match = /^v?(\d+)\./.exec(String(version).trim());
  if (!match) return Number.NaN;
  return Number(match[1]);
}

export function nodeIsSupported(version) {
  return nodeMajor(version) >= 22;
}

// Localiza o zip oficial do Node 22 na lista SHASUMS256.
export function nodeZipFromShasums(text, arch = "x64") {
  const suffix = arch === "arm64" ? "win-arm64.zip" : "win-x64.zip";
  const line = text
    .split(/\r?\n/)
    .map((item) => item.trim())
    .find((item) => item.endsWith(suffix) && item.includes("node-v"));
  if (!line) {
    throw new Error("Não foi possível localizar o Node.js 22 para Windows.");
  }
  const [hash, name] = line.split(/\s+/);
  if (!/^[a-f0-9]{64}$/.test(hash) || !/^node-v\d+\.\d+\.\d+-/.test(name)) {
    throw new Error("A lista oficial do Node.js veio em formato inesperado.");
  }
  return { hash, name };
}

export function npmCliPath(nodePath) {
  return path.join(
    path.dirname(nodePath),
    "node_modules",
    "npm",
    "bin",
    "npm-cli.js",
  );
}
