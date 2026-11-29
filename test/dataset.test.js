import test from "node:test";
import assert from "node:assert/strict";
import {
  datasetSchema,
  datasetCsv,
  parseDatasetCsv,
  sameDataset,
} from "../src/dataset.js";
import { XrayClient } from "../src/xray.js";

test("CSV preserva acentos, vírgulas, aspas, quebras e células vazias", () => {
  const data = {
    parameters: ["relatorio", "valor"],
    rows: [
      ['Relatório, "especial"\nlinha', ""],
      ["Outro", "17"],
    ],
  };
  assert.deepEqual(parseDatasetCsv("\uFEFF" + datasetCsv(data)), data);
  assert.equal(
    sameDataset(data, {
      parameters: ["valor", "relatorio"],
      rows: data.rows.map((r) => [r[1], r[0]]),
    }),
    true,
  );
  assert.equal(
    sameDataset(data, { ...data, rows: data.rows.toReversed() }),
    false,
  );
  assert.throws(() => parseDatasetCsv('a\n"não fechado'));
  assert.throws(() =>
    datasetSchema.parse({ parameters: ["a", "a"], rows: [["1", "2"]] }),
  );
  assert.throws(() =>
    datasetSchema.parse({ parameters: ["a"], rows: [["1", "2"]] }),
  );
});

test("Xray importa multipart com token e exporta dataset para conferência", async () => {
  const data = {
    parameters: ["relatorio"],
    rows: [["Issue List"], ["Test List"]],
  };
  let imported = false;
  const client = new XrayClient({
    clientId: "fake-id",
    clientSecret: "fake-secret",
    fetchImpl: async (url, options) => {
      if (url.endsWith("/authenticate")) return Response.json("fake-token");
      assert.equal(options.headers.Authorization, "Bearer fake-token");
      assert.equal(options.redirect, "error");
      assert.match(url, /testIssueKey=QA-2/);
      if (url.includes("/dataset/import")) {
        assert.equal(options.method, "POST");
        assert.equal(options.headers["Content-Type"], undefined); // boundary gerado pelo fetch
        assert.equal(options.body.get("file").name, "dataset.csv");
        assert.equal(await options.body.get("file").text(), datasetCsv(data));
        imported = true;
        return new Response("", { status: 200 });
      }
      assert.equal(options.method, "GET");
      return imported
        ? new Response(datasetCsv(data))
        : new Response("", { status: 404 });
    },
  });
  assert.equal(await client.getDataset("QA-2"), null);
  await client.importDataset("QA-2", data);
  assert.deepEqual(await client.getDataset("QA-2"), data);
});

test("403 de leitura não é interpretado como dataset vazio", async () => {
  const client = new XrayClient({
    clientId: "fake",
    clientSecret: "fake",
    fetchImpl: async () => new Response("segredo remoto", { status: 403 }),
  });
  client.token = "fake";
  await assert.rejects(client.getDataset("QA-2"), /HTTP 403/);
});
