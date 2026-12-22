import test from "node:test";
import assert from "node:assert/strict";
import {
  compactDataset,
  countIterations,
  datasetSchema,
  datasetCsv,
  emptyDataset,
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

const combined = {
  parameters: ["idioma"],
  rows: [["PT-BR"], ["ENG"]],
  combinatorial: [{ name: "relatorio", values: ["Issue List", "Test List"] }],
};
// Formato observado na exportação do Xray: linhas expandidas e "*" no cabeçalho.
const exported =
  "idioma,relatorio*\nPT-BR,Issue List\nENG,Issue List\nPT-BR,Test List\nENG,Test List\n";

test("combinatório vira CSV expandido e volta agrupado", () => {
  assert.equal(
    datasetCsv(combined).replaceAll('"', "").replaceAll("\r", ""),
    exported,
  );
  assert.equal(countIterations(combined), 4);
  assert.deepEqual(compactDataset(parseDatasetCsv(exported)), combined);
});

test("comparação combinatória ignora a ordem das linhas, mas não valores ou tipo", () => {
  const remote = parseDatasetCsv(exported);
  assert.equal(
    sameDataset({ ...remote, rows: remote.rows.toReversed() }, combined),
    true,
  );
  assert.equal(
    sameDataset({ ...remote, rows: remote.rows.with(0, ["PT-BR", "Outro"]) }, combined),
    false,
  );
  assert.equal(
    sameDataset({ ...remote, parameters: ["idioma", "relatorio"] }, combined),
    false,
  );
});

test("só parâmetros combinatórios dispensam linhas", () => {
  const data = datasetSchema.parse({
    combinatorial: ["a", "b", "c"].map((name) => ({ name, values: ["1", "2"] })),
  });
  assert.equal(countIterations(data), 8);
  assert.deepEqual(compactDataset(parseDatasetCsv(datasetCsv(data))), data);
});

test("combinações incompletas no Xray permanecem como linhas", () => {
  const partial = parseDatasetCsv("a,b*\n1,x\n1,y\n2,x\n");
  assert.deepEqual(compactDataset(partial), partial);
  assert.equal(countIterations(partial), 3);
});

test("dataset combinatório sem linhas no Xray ainda pode receber a importação", () => {
  const empty = compactDataset({ parameters: ["idioma", "relatorio*"], rows: [] });
  assert.equal(emptyDataset(empty, combined), true);
  assert.equal(emptyDataset({ parameters: ["outro*"], rows: [] }, combined), false);
});

test("combinatório recusa nome ou valor repetido, dataset vazio e excesso de iterações", () => {
  const values = (n) => Array.from({ length: n }, (_, i) => String(i));
  for (const bad of [
    { ...combined, combinatorial: [{ name: "idioma", values: ["x"] }] },
    { combinatorial: [{ name: "a", values: ["x", "x"] }] },
    { combinatorial: [{ name: "a*", values: ["x"] }] },
    { parameters: ["a"], rows: [] },
    {},
  ])
    assert.throws(() => datasetSchema.parse(bad));
  assert.throws(
    () =>
      datasetSchema.parse({
        combinatorial: [
          { name: "a", values: values(20) },
          { name: "b", values: values(11) },
        ],
      }),
    /200 iterações/,
  );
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
