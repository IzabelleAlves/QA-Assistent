import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PublicationService, digest } from "../src/publication.js";
import { testDescription } from "../src/publication-draft.js";
import { datasetCsv, parseDatasetCsv } from "../src/dataset.js";
import { XrayClient } from "../src/xray.js";
import { JiraClient } from "../src/jira.js";

const input = {
  storyKey: "QA-1",
  projectKey: "QA",
  tests: [
    {
      id: "CT-1",
      destination: { mode: "create" },
      title: "Validar cadastro no Gantt Chart",
      reports: ["Gantt Chart"],
      notes: "Confirmar que o cadastro de Ana cria a conta.",
      preconditions: "Usuário na tela de cadastro",
      criteria: ["CA-1"],
      sources: ["QA-1"],
      steps: [
        {
          action: "O usuário envia o cadastro",
          data: "Ana",
          expectedResult: "Conta criada",
        },
      ],
    },
  ],
};
// Monta um serviço de publicação com Jira e Xray simulados para os testes.
async function fixture() {
  await mkdir("outputs/test-runs", { recursive: true });
  const directory = await mkdtemp(join("outputs/test-runs", "qa-xray-test-"));
  const state = {
    creates: 0,
    links: 0,
    linked: false,
    failLink: false,
    uncertain: false,
    enabled: true,
  };
  const target = {
    jiraSite: "https://example.atlassian.net",
    xraySite: "https://xray.cloud.getxray.app",
    linkTypeId: "100",
    testRelation: "outward",
    testRelationLabel: "tests",
    extraFields: {},
  };
  const jira = {
    getIssue: async (key) => ({ key, type: "Story" }),
    request: async (path, body) => {
      if (path === "issueLinkType")
        return {
          issueLinkTypes: [
            { id: "100", outward: "tests", inward: "is tested by" },
          ],
        };
      if (path === "issueLink") {
        state.links++;
        assert.equal(body.inwardIssue.key, "QA-2");
        assert.equal(body.outwardIssue.key, "QA-1");
        if (state.failLink) throw new Error("503");
        state.linked = true;
        return {};
      }
      return {
        fields: {
          issuelinks: state.linked
            ? [{ type: { id: "100" }, outwardIssue: { key: "QA-1" } }]
            : [],
        },
      };
    },
  };
  const xray = {
    authenticate: async () => {},
    createTest: async (fields, steps) => {
      state.creates++;
      assert.equal(fields.project.key, "QA");
      assert.deepEqual(fields.labels, ["AI"]);
      state.description = fields.description;
      assert.doesNotMatch(fields.description, /Marcador:|qa-draft-/);
      assert.deepEqual(steps, [
        {
          action: "O usuário envia o cadastro",
          data: "Ana",
          result: "Conta criada",
        },
      ]);
      if (state.uncertain) throw new Error("timeout");
      return { key: "QA-2", issueId: "102", warnings: [] };
    },
  };
  const service = new PublicationService({
    directory,
    getTarget: () => target,
    getJira: () => jira,
    getXray: () => xray,
    writesEnabled: () => state.enabled,
  });
  return { service, state, target, jira, xray };
}

test("rascunho recusa título e action fora do padrão", async () => {
  const { service, state } = await fixture();
  const badTitle = structuredClone(input);
  badTitle.tests[0].title = "Cadastro válido";
  await assert.rejects(service.prepare(badTitle), /Validar/);
  const badAction = structuredClone(input);
  badAction.tests[0].steps[0].action = "Enviar";
  await assert.rejects(service.prepare(badAction), /O usuário/);
  assert.equal(state.creates, 0);
});

test("título de teste novo exige o nome do report", async () => {
  const { service, state } = await fixture();
  const draft = structuredClone(input);
  draft.tests[0].title = "Validar cadastro";
  await assert.rejects(service.prepare(draft), /nome do report/);
  draft.tests[0].title = "Validar cadastro no gantt  chart";
  await service.prepare(draft);
  delete draft.tests[0].reports;
  await assert.rejects(service.prepare(draft), /pergunte ao QA/);
  assert.equal(state.creates, 0);
});

test("vários reports usam nos reports no título e são listados na descrição", async () => {
  const { service, state } = await fixture();
  const draft = structuredClone(input);
  draft.tests[0].reports = ["Gantt Chart", "Issue List"];
  await assert.rejects(service.prepare(draft), /nos reports/);
  draft.tests[0].title = "Validar cadastro nos reports";
  const r = await service.prepare(draft);
  await service.approve(r.id, r.hash);
  assert.equal((await service.publish(r.id)).results[0].state, "linked");
  assert.match(state.description, /Reports: Gantt Chart, Issue List\./);
});

test("um único report não é repetido na descrição", () => {
  assert.doesNotMatch(testDescription(input.tests[0]), /Reports:/);
});

test("rascunho salvo antes da regra do report ainda é lido", async () => {
  const { service } = await fixture();
  const r = await service.prepare(input);
  const stored = JSON.parse(await readFile(service.path(r.id), "utf8"));
  stored.draft.tests[0].title = "Validar cadastro";
  delete stored.draft.tests[0].reports;
  stored.hash = digest({
    draft: stored.draft,
    target: stored.target,
    existing: stored.existing,
  });
  await writeFile(service.path(r.id), JSON.stringify(stored));
  assert.equal((await service.read(r.id)).id, r.id);
});

test("rascunho recusa issue que não é história", async () => {
  const { service, jira, state } = await fixture();
  jira.getIssue = async (key) => ({ key, type: "Bug" });
  await assert.rejects(service.prepare(input), /somente histórias/);
  assert.equal(state.creates, 0);
});

test("rascunho sem aprovação ou escrita habilitada nunca cria teste", async () => {
  const { service, state } = await fixture();
  const r = await service.prepare(input);
  await assert.rejects(service.publish(r.id), /aprovação/);
  await service.approve(r.id, r.hash);
  state.enabled = false;
  await assert.rejects(service.publish(r.id), /desativada/);
  assert.equal(state.creates, 0);
});

const datasetInput = () => ({
  ...input,
  tests: [
    {
      ...input.tests[0],
      title: "Validar abertura nos reports",
      reports: [
        "Issue List",
        "Hierarchical List",
        "Test List",
        "Requirement List",
        "Custom API Object List",
      ],
      steps: [
        {
          action: "O usuário abre o relatório ${relatorio}",
          data: "",
          expectedResult: "Tela carregada",
        },
      ],
      dataset: {
        parameters: ["relatorio"],
        rows: [
          "Issue List",
          "Hierarchical List",
          "Test List",
          "Requirement List",
          "Custom API Object List",
        ].map((v) => [v]),
      },
    },
  ],
});

for (const mode of [
  "success",
  "timeout-after-write",
  "timeout-before-write",
  "divergent",
]) {
  test(`dataset: uma issue e cinco iterações; recuperação ${mode}`, async () => {
    const { service, state, xray } = await fixture();
    let remote = null,
      imports = 0;
    xray.createTest = async (fields, steps) => {
      state.creates++;
      assert.equal(steps[0].action, "O usuário abre o relatório ${relatorio}");
      assert.deepEqual(fields.labels, ["AI"]);
      return { key: "QA-2", issueId: "102" };
    };
    xray.getDataset = async () => remote;
    xray.importDataset = async (key, data) => {
      assert.equal(key, "QA-2");
      imports++;
      if (mode !== "timeout-before-write") remote = structuredClone(data);
      if (mode === "divergent") remote.rows.pop();
      if (mode.startsWith("timeout")) throw new Error("timeout");
    };
    const r = await service.prepare(datasetInput(), ["CT-1"]);
    await service.approve(r.id, r.hash);
    let result = await service.publish(r.id);
    assert.equal(
      result.results[0].datasetState,
      mode === "success" ? "confirmed" : "uncertain",
    );
    result = await service.publish(r.id);
    const confirmed = ["success", "timeout-after-write"].includes(mode);
    assert.equal(result.results[0].state, confirmed ? "linked" : "created");
    if (confirmed) assert.equal(result.results[0].iterations, 5);
    assert.equal(state.creates, 1);
    assert.equal(imports, 1);
    assert.equal(state.links, confirmed ? 1 : 0);
  });
}

test("dataset combinatório publica uma issue e confirma as combinações do Xray", async () => {
  const { service, state, xray } = await fixture();
  const draft = datasetInput();
  const [t] = draft.tests;
  t.steps[0].data = "${idioma}";
  t.dataset = {
    combinatorial: [
      { name: "idioma", values: ["PT-BR", "ENG"] },
      { name: "relatorio", values: t.reports },
    ],
  };
  let remote = null;
  xray.createTest = async () => {
    state.creates++;
    return { key: "QA-2", issueId: "102" };
  };
  xray.getDataset = async () => remote;
  xray.importDataset = async (key, data) => {
    // O Xray devolve as linhas expandidas, em ordem própria.
    remote = parseDatasetCsv(datasetCsv(data));
    remote.rows.reverse();
  };
  const r = await service.prepare(draft);
  await service.approve(r.id, r.hash);
  const [result] = (await service.publish(r.id)).results;
  assert.equal(result.state, "linked");
  assert.equal(result.datasetState, "confirmed");
  assert.equal(result.iterations, 10);
  assert.equal(state.creates, 1);

  t.steps[0].data = "";
  await assert.rejects(service.prepare(draft), /Parâmetros/);
});

test("dataset pertence à versão aprovada e parâmetros ausentes são rejeitados", async () => {
  const { service } = await fixture();
  const bad = datasetInput();
  bad.tests[0].dataset.parameters = ["outro"];
  await assert.rejects(service.prepare(bad), /Parâmetros/);
  delete bad.tests[0].dataset;
  await assert.rejects(service.prepare(bad), /Parâmetros/);
  const r = await service.prepare(datasetInput());
  await service.approve(r.id, r.hash);
  const stored = JSON.parse(await readFile(service.path(r.id), "utf8"));
  stored.draft.tests[0].dataset.rows[0][0] = "Alterado";
  await writeFile(service.path(r.id), JSON.stringify(stored));
  await assert.rejects(service.publish(r.id), /alterado/);
});

test("dataset existente divergente impede preparar alteração no Test", async () => {
  const { service, jira, xray, state } = await fixture();
  jira.request = async () => ({
    id: "102",
    fields: { project: { key: "QA" }, summary: "Teste" },
  });
  xray.getTest = async () => ({ testType: { name: "Manual" }, steps: [] });
  xray.getDataset = async () => ({
    parameters: ["relatorio"],
    rows: [["Outro"]],
  });
  const draft = datasetInput();
  draft.tests[0].destination = { mode: "existing", issueKey: "QA-2" };
  await assert.rejects(service.prepare(draft), /outro dataset/);
  assert.equal(state.creates, 0);
});

for (const changed of [false, true]) {
  test(`dataset existente idêntico é preservado; mudança após revisão=${changed}`, async () => {
    const { service, jira, xray, state } = await fixture();
    const draft = datasetInput();
    draft.tests[0].destination = { mode: "existing", issueKey: "QA-2" };
    const original = jira.request;
    jira.request = async (path, body) =>
      path.includes("summary,project")
        ? { id: "102", fields: { project: { key: "QA" }, summary: "Teste" } }
        : original(path, body);
    const steps = [];
    let dataset = structuredClone(draft.tests[0].dataset),
      imports = 0;
    xray.getTest = async () => ({ testType: { name: "Manual" }, steps });
    xray.addTestStep = async (id, step) => steps.push(step);
    xray.getDataset = async () => dataset;
    xray.importDataset = async () => {
      imports++;
    };
    const r = await service.prepare(draft);
    await service.approve(r.id, r.hash);
    if (changed) {
      dataset = { ...dataset, rows: [["Alterado"]] };
      await assert.rejects(service.publish(r.id), /Dataset existente mudou/);
      assert.equal(steps.length, 0);
    } else {
      const result = await service.publish(r.id);
      assert.equal(result.results[0].state, "linked");
      assert.equal(result.results[0].datasetState, "confirmed");
      assert.equal(steps.length, 1);
    }
    assert.equal(imports, 0);
    assert.equal(state.creates, 0);
  });
}
test("aprovação exata cria passos e vínculo; repetir não duplica", async () => {
  const { service, state } = await fixture();
  const r = await service.prepare(input);
  await service.approve(r.id, r.hash);
  assert.equal((await service.publish(r.id)).results[0].state, "linked");
  assert.match(
    state.description,
    /Confirmar que o cadastro de Ana cria a conta\./,
  );
  assert.match(
    state.description,
    /Observação: este teste precisa da pré-condição: Usuário na tela de cadastro/,
  );
  assert.doesNotMatch(state.description, /CA-1/);
  await service.publish(r.id);
  assert.equal(state.creates, 1);
  assert.equal(state.links, 1);
});
test("falha no vínculo retoma sem recriar", async () => {
  const { service, state } = await fixture();
  const r = await service.prepare(input);
  await service.approve(r.id, r.hash);
  state.failLink = true;
  assert.equal((await service.publish(r.id)).results[0].state, "created");
  state.failLink = false;
  assert.equal((await service.publish(r.id)).results[0].state, "linked");
  assert.equal(state.creates, 1);
});
test("timeout de criação bloqueia repetição automática", async () => {
  const { service, state } = await fixture();
  const r = await service.prepare(input);
  await service.approve(r.id, r.hash);
  state.uncertain = true;
  assert.equal((await service.publish(r.id)).results[0].state, "uncertain");
  await assert.rejects(service.publish(r.id), /incerto/);
  assert.equal(state.creates, 1);
});
test("mudança de destino e conteúdo invalidam aprovação", async () => {
  const { service, state, target } = await fixture();
  const r = await service.prepare(input);
  await service.approve(r.id, r.hash);
  target.linkTypeId = "999";
  await assert.rejects(service.publish(r.id), /mudou/);
  const stored = JSON.parse(await readFile(service.path(r.id), "utf8"));
  stored.draft.tests[0].title = "Validar outro cadastro";
  await writeFile(service.path(r.id), JSON.stringify(stored));
  await assert.rejects(service.publish(r.id), /alterado/);
  assert.equal(state.creates, 0);
});
test("IDs repetidos e travessia de diretório são rejeitados", async () => {
  const { service } = await fixture();
  await assert.rejects(
    service.prepare({ ...input, tests: [input.tests[0], input.tests[0]] }),
  );
  assert.throws(() => service.path("../.env"));
});

test("seleção de um entre três cenários publica só o escolhido e rejeita extras", async () => {
  const { service, state } = await fixture();
  const proposed = [1, 2, 3].map((n) => ({
    ...input.tests[0],
    id: `CT-${n}`,
    title: `Validar caso ${n} no Gantt Chart`,
  }));
  await assert.rejects(
    service.prepare({ ...input, tests: proposed }, ["CT-2"]),
    /Cada teste aprovado/,
  );
  const selected = {
    ...proposed[1],
    notes:
      "Escopo da história. DU-01: esclarecimento do PO informado pelo QA: nome obrigatório.",
    sources: ["QA-1", "DU-01: resposta trazida pelo QA no chat"],
  };
  const r = await service.prepare({ ...input, tests: [selected] }, ["CT-2"]);
  assert.deepEqual(r.draft.approvedTestIds, ["CT-2"]);
  assert.equal(r.draft.tests[0].notes, selected.notes);
  await service.approve(r.id, r.hash);
  const result = await service.publish(r.id);
  assert.deepEqual(
    result.results.map((t) => t.id),
    ["CT-2"],
  );
  assert.equal(result.results[0].state, "linked");
  assert.equal(state.creates, 1);
});

test("rejeita agrupamento ou omissão de casos declarados no escopo aprovado", async () => {
  const { service, state } = await fixture();
  const ids = Array.from({ length: 8 }, (_, i) => `CT-${i + 1}`);
  await assert.rejects(service.prepare(input, ids), /Cada teste aprovado/);
  await assert.rejects(service.prepare(input, ["CT-2"]), /Cada teste aprovado/);
  await assert.rejects(
    service.prepare(input, ["CT-1", "CT-1"]),
    /Cada teste aprovado/,
  );
  assert.equal(state.creates, 0);
});

test("oito casos aprovados criam oito issues distintas com passos próprios e vínculos sem duplicar na retomada", async () => {
  const { service, jira, xray } = await fixture();
  const tests = Array.from({ length: 8 }, (_, i) => ({
    id: `CT-${i + 1}`,
    title: `Validar caso ${i + 1} no Gantt Chart`,
    reports: ["Gantt Chart"],
    destination: { mode: "create" },
    steps: [
      {
        action: `O usuário executa a ação ${i + 1}`,
        data: `Dado ${i + 1}`,
        expectedResult: `Resultado ${i + 1}`,
      },
    ],
  }));
  const created = [];
  const linked = new Set();
  xray.createTest = async (fields, steps) => {
    const index = created.length;
    assert.equal(fields.summary, tests[index].title);
    assert.deepEqual(fields.labels, ["AI"]);
    assert.deepEqual(steps, [
      {
        action: tests[index].steps[0].action,
        data: tests[index].steps[0].data,
        result: tests[index].steps[0].expectedResult,
      },
    ]);
    const item = {
      key: `QA-${index + 10}`,
      issueId: String(index + 110),
      warnings: [],
    };
    created.push(item);
    return item;
  };
  const originalRequest = jira.request;
  jira.request = async (path, body) => {
    if (path === "issueLinkType") return originalRequest(path, body);
    if (path === "issueLink") {
      assert.equal(body.outwardIssue.key, "QA-1");
      linked.add(body.inwardIssue.key);
      return {};
    }
    const key = path.match(/^issue\/(QA-\d+)/)[1];
    return {
      fields: {
        issuelinks: linked.has(key)
          ? [{ type: { id: "100" }, outwardIssue: { key: "QA-1" } }]
          : [],
      },
    };
  };
  const r = await service.prepare(
    { ...input, tests },
    tests.map((t) => t.id),
  );
  assert.deepEqual(
    r.draft.approvedTestIds,
    tests.map((t) => t.id),
  );
  await service.approve(r.id, r.hash);
  const result = await service.publish(r.id);
  assert.equal(result.results.length, 8);
  assert.equal(new Set(result.results.map((t) => t.key)).size, 8);
  assert.ok(result.results.every((t) => t.state === "linked"));
  assert.equal(linked.size, 8);
  await service.publish(r.id);
  assert.equal(created.length, 8);
});
test("lock impede duas publicações simultâneas", async () => {
  const { service } = await fixture();
  const r = await service.prepare(input);
  await service.locked(r.id, async () => {
    await assert.rejects(service.publish(r.id), /lock|andamento/);
  });
});
test("cliente Xray usa autenticação própria, variáveis GraphQL e erros sanitizados", async () => {
  let calls = 0;
  const xray = new XrayClient({
    clientId: "id",
    clientSecret: "secret",
    fetchImpl: async (url, init) => {
      calls++;
      assert.equal(init.redirect, "error");
      if (url.endsWith("/authenticate"))
        return { ok: true, json: async () => "jwt" };
      assert.equal(init.headers.Authorization, "Bearer jwt");
      assert.equal(JSON.parse(init.body).variables.steps[0].result, "OK");
      return {
        ok: true,
        json: async () => ({
          data: {
            createTest: {
              test: { issueId: "2", jira: { key: "QA-2" } },
              warnings: [],
            },
          },
        }),
      };
    },
  });
  assert.equal(
    (
      await xray.createTest({ summary: "test" }, [
        { action: "A", data: "", result: "OK" },
      ])
    ).key,
    "QA-2",
  );
  assert.equal(calls, 2);
  assert.throws(
    () =>
      new XrayClient({
        baseUrl: "https://evil.example",
        clientId: "id",
        clientSecret: "secret",
      }),
  );
  const bad = new XrayClient({
    clientId: "id",
    clientSecret: "secret",
    fetchImpl: async () => ({ ok: false, status: 401 }),
  });
  await assert.rejects(
    bad.authenticate(),
    (e) => /401/.test(e.message) && !/secret/.test(e.message),
  );
});
test("Jira aceita resposta vazia de criação de vínculo", async () => {
  const jira = new JiraClient({
    baseUrl: "https://example.atlassian.net",
    email: "fake",
    token: "fake",
    fetchImpl: async () => ({
      ok: true,
      status: 201,
      json: async () => {
        throw new Error("empty");
      },
    }),
  });
  assert.deepEqual(
    await jira.request("issueLink", { type: { id: "100" } }),
    {},
  );
});

test("reconciliação verifica marcador e passos antes de retomar vínculo", async () => {
  const { service, state, jira, xray } = await fixture();
  const r = await service.prepare(input);
  await service.approve(r.id, r.hash);
  state.uncertain = true;
  await service.publish(r.id);
  const original = jira.request;
  jira.request = async (path, body) =>
    path.includes("fields=labels")
      ? {
          id: "102",
          fields: {
            summary: input.tests[0].title,
            project: { key: "QA" },
            labels: ["AI"],
            // O Jira devolve os parágrafos separados por uma única quebra.
            description: testDescription(input.tests[0]).replace(/\n\n/g, "\n"),
          },
        }
      : original(path, body);
  xray.getTest = async () => ({
    testType: { name: "Manual" },
    steps: [
      { action: "O usuário envia o cadastro", data: "Ana", result: "Outro" },
    ],
  });
  await assert.rejects(service.reconcile(r.id, "CT-1", "QA-2"), /Passos/);
  xray.getTest = async () => ({
    testType: { name: "Manual" },
    steps: [
      {
        action: "O usuário envia o cadastro",
        data: "Ana",
        result: "Conta criada",
      },
    ],
  });
  await service.reconcile(r.id, "CT-1", "QA-2");
  assert.equal((await service.publish(r.id)).results[0].state, "linked");
  assert.equal(state.creates, 1);
});

test("GraphQL com erro parcial não é tratado como criação confirmada", async () => {
  const xray = new XrayClient({
    clientId: "id",
    clientSecret: "secret",
    fetchImpl: async (url) => ({
      ok: true,
      json: async () =>
        url.endsWith("authenticate")
          ? "jwt"
          : { errors: [{ message: "private" }], data: { createTest: null } },
    }),
  });
  await assert.rejects(
    xray.createTest({}, []),
    (e) => /GraphQL/.test(e.message) && !e.message.includes("private"),
  );
});

// Cenário em que o destino é acrescentar passos a um Test que já existe.
async function existingFixture() {
  const f = await fixture();
  const request = f.jira.request;
  f.jira.request = async (path, body) =>
    path.includes("fields=summary,project")
      ? {
          id: "102",
          fields: {
            summary: "Test existente",
            project: { key: "QA" },
            issuelinks: [],
          },
        }
      : request(path, body);
  f.remoteSteps = [{ action: "Passo original", data: "", result: "Original" }];
  f.xray.getTest = async () => ({
    testType: { name: "Manual" },
    steps: structuredClone(f.remoteSteps),
  });
  f.xray.addTestStep = async (id, step) => {
    assert.equal(id, "102");
    f.remoteSteps.push(step);
  };
  f.input = {
    ...input,
    tests: [
      {
        ...input.tests[0],
        destination: { mode: "existing", issueKey: "QA-2" },
      },
    ],
  };
  return f;
}

test("destino explícito é obrigatório; não cria por padrão", async () => {
  const { service } = await fixture();
  const noChoice = structuredClone(input);
  delete noChoice.tests[0].destination;
  await assert.rejects(service.prepare(noChoice));
});
test("Test existente recebe passos preservando os atuais sem criar issue", async () => {
  const f = await existingFixture();
  const r = await f.service.prepare(f.input);
  assert.equal(r.existing["CT-1"].steps.length, 1);
  await assert.rejects(f.service.publish(r.id), /aprovação/);
  assert.equal(f.remoteSteps.length, 1);
  await f.service.approve(r.id, r.hash);
  const result = await f.service.publish(r.id);
  assert.equal(result.results[0].state, "linked");
  assert.equal(result.results[0].key, "QA-2");
  assert.equal(f.remoteSteps.length, 2);
  assert.equal(f.remoteSteps[0].action, "Passo original");
  assert.equal(f.state.creates, 0);
  await f.service.publish(r.id);
  assert.equal(f.remoteSteps.length, 2);
});
test("mudança dos passos existentes após aprovação bloqueia atualização", async () => {
  const f = await existingFixture();
  const r = await f.service.prepare(f.input);
  await f.service.approve(r.id, r.hash);
  f.remoteSteps[0].action = "Mudança externa";
  await assert.rejects(f.service.publish(r.id), /mudaram/);
  assert.equal(f.remoteSteps.length, 1);
  assert.equal(f.state.creates, 0);
});
test("destino precisa ser Test Manual e não pode ser a própria história", async () => {
  const f = await existingFixture();
  f.xray.getTest = async () => ({ testType: { name: "Generic" }, steps: [] });
  await assert.rejects(f.service.prepare(f.input), /Manual/);
  f.input.tests[0].destination.issueKey = "QA-1";
  await assert.rejects(f.service.prepare(f.input));
});
test("falha de vínculo após atualizar não adiciona passos novamente", async () => {
  const f = await existingFixture();
  const r = await f.service.prepare(f.input);
  await f.service.approve(r.id, r.hash);
  f.state.failLink = true;
  assert.equal((await f.service.publish(r.id)).results[0].state, "created");
  f.state.failLink = false;
  assert.equal((await f.service.publish(r.id)).results[0].state, "linked");
  assert.equal(f.remoteSteps.length, 2);
  assert.equal(f.state.creates, 0);
});
test("timeout de adição bloqueia repetição e permite reconciliar resultado confirmado", async () => {
  const f = await existingFixture();
  const r = await f.service.prepare(f.input);
  await f.service.approve(r.id, r.hash);
  f.xray.addTestStep = async (id, step) => {
    f.remoteSteps.push(step);
    throw new Error("timeout");
  };
  assert.equal(
    (await f.service.publish(r.id)).results[0].state,
    "update_uncertain",
  );
  await assert.rejects(f.service.publish(r.id), /incerto/);
  await f.service.reconcile(r.id, "CT-1", "QA-2");
  assert.equal((await f.service.publish(r.id)).results[0].state, "linked");
  assert.equal(f.remoteSteps.length, 2);
});

// Cenário em que o destino é só vincular um Test existente, sem alterar o conteúdo.
async function reuseFixture() {
  const f = await existingFixture();
  f.input = structuredClone(f.input);
  f.input.tests[0].destination.mode = "reuse";
  f.input.tests[0].steps = [];
  f.dataset = { parameters: ["nome"], rows: [["Ana"]] };
  f.xray.getDataset = async () => structuredClone(f.dataset);
  f.xray.addTestStep = async () => assert.fail("Reuso não adiciona passos");
  f.xray.importDataset = async () => assert.fail("Reuso não importa dataset");
  return f;
}

test("reaproveitamento apenas vincula Test existente e retoma sem criar ou alterar conteúdo", async () => {
  const f = await reuseFixture();
  const before = structuredClone(f.remoteSteps);
  const r = await f.service.prepare(f.input);
  assert.equal(r.existing["CT-1"].policy, "link-only");
  await assert.rejects(f.service.publish(r.id), /aprovação/);
  await f.service.approve(r.id, r.hash);
  f.state.failLink = true;
  assert.equal((await f.service.publish(r.id)).results[0].state, "created");
  f.state.failLink = false;
  const result = await f.service.publish(r.id);
  assert.equal(result.results[0].operation, "reused");
  assert.equal(result.results[0].key, "QA-2");
  assert.equal(result.results[0].state, "linked");
  await f.service.publish(r.id);
  assert.equal(f.state.links, 2);
  assert.equal(f.state.creates, 0);
  assert.deepEqual(f.remoteSteps, before);
});

test("reaproveitamento reconhece vínculo existente sem nova escrita", async () => {
  const f = await reuseFixture();
  f.dataset = null;
  f.state.linked = true;
  const r = await f.service.prepare(f.input);
  await f.service.approve(r.id, r.hash);
  assert.equal((await f.service.publish(r.id)).results[0].state, "linked");
  assert.equal(f.state.links, 0);
  assert.equal(f.state.creates, 0);
});

for (const field of ["steps", "dataset"]) {
  test(`reaproveitamento bloqueia mudança remota em ${field}`, async () => {
    const f = await reuseFixture();
    const r = await f.service.prepare(f.input);
    await f.service.approve(r.id, r.hash);
    if (field === "steps") f.remoteSteps[0].result = "Alterado";
    else f.dataset.rows[0][0] = "Outro";
    await assert.rejects(f.service.publish(r.id), /mudou/);
    assert.equal(f.state.links, 0);
    assert.equal(f.state.creates, 0);
  });
}

test("reaproveitamento rejeita adições de passos e dataset", async () => {
  const f = await reuseFixture();
  f.input.tests[0].steps = input.tests[0].steps;
  await assert.rejects(f.service.prepare(f.input), /Reaproveitamento/);
  f.input.tests[0].steps = [];
  f.input.tests[0].dataset = f.dataset;
  await assert.rejects(f.service.prepare(f.input), /Reaproveitamento/);
});

test("consulta de candidato retorna conteúdo existente para avaliar equivalência", async () => {
  const f = await reuseFixture();
  const result = await f.service.inspectTest("QA-2");
  assert.equal(result.issueKey, "QA-2");
  assert.deepEqual(result.steps, f.remoteSteps);
  assert.deepEqual(result.dataset, f.dataset);
  assert.equal(f.state.creates, 0);
});

test("reaproveitamento literal preserva chave, título e histórias anteriores com complemento novo", async () => {
  const f = await reuseFixture();
  let complementLinked = false;
  f.xray.createTest = async () => {
    f.state.creates++;
    return { key: "QA-11", issueId: "111" };
  };
  const originLinks = ["QA-9", "QA-10"].map((key) => ({
    type: { id: "100" },
    outwardIssue: { key },
  }));
  const request = f.jira.request;
  f.jira.request = async (path, body) => {
    if (path === "issueLink" && body.inwardIssue.key === "QA-11") {
      complementLinked = true;
      return {};
    }
    if (path.startsWith("issue/QA-11?"))
      return {
        fields: {
          issuelinks: complementLinked
            ? [{ type: { id: "100" }, outwardIssue: { key: "QA-1" } }]
            : [],
        },
      };
    const result = await request(path, body);
    if (result.fields)
      result.fields.issuelinks = [
        ...originLinks,
        ...(result.fields.issuelinks ?? []),
      ];
    return result;
  };
  f.input.tests[0].title = "Título antigo sem prefixo";
  const candidate = await f.service.inspectTest("QA-2");
  assert.deepEqual(
    candidate.originStories.map((s) => s.key),
    ["QA-9", "QA-10"],
  );
  f.input.tests.push({ ...structuredClone(input.tests[0]), id: "CT-2" });
  const r = await f.service.prepare(f.input);
  assert.equal(r.draft.tests[0].title, "Test existente");
  assert.equal(r.draft.tests[0].destination.issueKey, "QA-2");
  assert.deepEqual(
    r.existing["CT-1"].originStories.map((s) => s.key),
    ["QA-9", "QA-10"],
  );
  await f.service.approve(r.id, r.hash);
  const result = await f.service.publish(r.id);
  assert.equal(f.state.creates, 1);
  assert.equal(result.results[1].key, "QA-11");
  assert.equal(result.results[1].state, "linked");
  assert.equal(result.results[0].key, "QA-2");
  assert.equal(result.results[0].operation, "reused");
  assert.equal(result.results[0].state, "linked");
  assert.deepEqual(
    result.results[0].originStories.map((s) => s.key),
    ["QA-9", "QA-10"],
  );
  const links = (await f.jira.request("issue/QA-2?fields=issuelinks")).fields
    .issuelinks;
  assert.deepEqual(
    links.map((l) => l.outwardIssue.key),
    ["QA-9", "QA-10", "QA-1"],
  );
});
