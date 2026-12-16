// CLI local para listar vínculos, mostrar, aprovar ou reutilizar um rascunho no Xray.
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline/promises";
import { publicationFromEnv } from "../src/publication-runtime.js";

try {
  try {
    loadEnvFile(fileURLToPath(new URL("../.env", import.meta.url)));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const [command, id, testId, issueKey] = process.argv.slice(2);
  const service = publicationFromEnv();
  if (command === "links") {
    console.log(
      JSON.stringify(await service.getJira().request("issueLinkType"), null, 2),
    );
  } else if (command === "show") {
    console.log(JSON.stringify(await service.read(id), null, 2));
  } else if (command === "reconcile") {
    console.log(
      JSON.stringify(await service.reconcile(id, testId, issueKey), null, 2),
    );
  } else if (command === "approve") {
    if (!process.stdin.isTTY || !process.stdout.isTTY)
      throw new Error(
        "A aprovação deve ser feita pelo QA em terminal interativo. Não há opção --yes.",
      );
    const record = await service.read(id);
    // JSON escapado evita executar sequências de controle vindas de requisitos externos.
    console.log(
      JSON.stringify(
        {
          id,
          hash: record.hash,
          destination: record.target,
          draft: record.draft,
          existingTests: record.existing,
        },
        null,
        2,
      ),
    );
    const rl = createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    try {
      const phrase = `APROVAR ${id} ${record.hash.slice(0, 12)}`;
      const answer = await rl.question(
        `\nConfira TODOS os testes e o destino acima. Para aprovar esta versão, digite:\n${phrase}\n> `,
      );
      if (answer !== phrase) throw new Error("Aprovação cancelada.");
      console.log(
        JSON.stringify(await service.approve(id, record.hash), null, 2),
      );
    } finally {
      rl.close();
    }
  } else
    throw new Error(
      "Uso: node scripts/xray-review.js links | show ID | approve ID | reconcile ID CT_ID CHAVE_EXISTENTE",
    );
} catch (error) {
  console.error(
    error instanceof SyntaxError
      ? "Configuração ou rascunho inválido."
      : error.message,
  );
  process.exitCode = 1;
}
