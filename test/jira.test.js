import test from "node:test";
import assert from "node:assert/strict";
import {
  JiraClient,
  adfToText,
  isStoryType,
  assertStoryIssue,
} from "../src/jira.js";

const config = {
  baseUrl: "https://exemplo.atlassian.net",
  email: "teste@example.com",
  token: "fake-token",
};
const response = (data) => ({ ok: true, json: async () => data });

test("somente história é aceita para criar testes", () => {
  assert.equal(isStoryType("História"), true);
  assert.equal(isStoryType("User Story"), true);
  assert.equal(isStoryType("Bug"), false);
  assert.equal(isStoryType("Tarefa"), false);
  assert.equal(isStoryType("Épico"), false);
  assert.equal(isStoryType(""), false);
  assert.equal(assertStoryIssue({ key: "QA-1", type: "Story" }).key, "QA-1");
  assert.throws(
    () => assertStoryIssue({ key: "QA-9", type: "Subtarefa" }),
    /QA-9/,
  );
  assert.throws(() => assertStoryIssue({ key: "QA-8" }), /não identificado/);
});

test("ADF preserva separação de parágrafos e quebra de linha", () => {
  assert.equal(
    adfToText({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Regra 1" }] },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Regra 2" },
            { type: "hardBreak" },
            { type: "text", text: "Detalhe" },
          ],
        },
      ],
    }),
    "Regra 1\nRegra 2\nDetalhe\n",
  );
});

test("tipo da issue consulta somente issuetype", async () => {
  const client = new JiraClient({
    ...config,
    acceptanceField: "customfield_123",
    fetchImpl: async (url) => {
      assert.match(url, /issue\/DVT-95\?fields=issuetype$/);
      return response({
        key: "DVT-95",
        fields: {
          issuetype: { name: "Bug" },
          description: "não deve ser lido",
        },
      });
    },
  });
  assert.deepEqual(await client.getIssueType("DVT-95"), {
    key: "DVT-95",
    type: "Bug",
  });
});

test("consulta inclui campo customizado e normaliza critérios", async () => {
  const client = new JiraClient({
    ...config,
    acceptanceField: "customfield_123",
    fetchImpl: async (url, init) => {
      assert.match(url, /issue\/QA-1\?fields=.*customfield_123/);
      assert.equal(init.redirect, "error");
      return response({
        key: "QA-1",
        fields: { customfield_123: "Aceitar cupom ativo" },
      });
    },
  });
  assert.equal(
    (await client.getIssue("QA-1")).acceptanceCriteria,
    "Aceitar cupom ativo",
  );
});

test("busca percorre páginas, remove duplicatas e informa conclusão", async () => {
  let count = 0;
  const client = new JiraClient({
    ...config,
    fetchImpl: async (url, init) => {
      assert.match(url, /search\/jql$/);
      const body = JSON.parse(init.body);
      count++;
      if (count === 1)
        return response({
          issues: [{ key: "QA-1" }],
          nextPageToken: "pagina2",
          isLast: false,
        });
      assert.equal(body.nextPageToken, "pagina2");
      return response({
        issues: [{ key: "QA-1" }, { key: "QA-2" }],
        isLast: true,
      });
    },
  });
  const result = await client.search("project = QA");
  assert.deepEqual(
    result.issues.map((i) => i.key),
    ["QA-1", "QA-2"],
  );
  assert.equal(result.truncated, false);
  assert.equal(result.pages, 2);
});

test("busca limitada nunca declara consulta exaustiva", async () => {
  const client = new JiraClient({
    ...config,
    fetchImpl: async () =>
      response({ issues: [], nextPageToken: "mais", isLast: false }),
  });
  assert.equal((await client.search("project = QA", 1)).truncated, true);
});

test("rejeita destinos arbitrários, HTTP e chave malformada", async () => {
  for (const baseUrl of [
    "http://exemplo.atlassian.net",
    "https://atlassian.net.evil.example",
    "https://exemplo.atlassian.net/path",
  ]) {
    assert.throws(() => new JiraClient({ ...config, baseUrl }));
  }
  await assert.rejects(
    new JiraClient(config).getIssue("../myself"),
    /Chave inválida/,
  );
});

test("chave encontrada em um de dois sites segue nesse site", async () => {
  const urls = [];
  const client = new JiraClient({
    ...config,
    baseUrl: "https://lab.exemplo.atlassian.net",
    sites: "https://prod.exemplo.atlassian.net",
    fetchImpl: async (url) => {
      urls.push(url);
      if (url.startsWith("https://prod.exemplo.atlassian.net"))
        return { ok: false, status: 404 };
      return response({
        key: url.includes("QA-1") ? "QA-1" : "DVT-95",
        fields: { issuetype: { name: "Test Plan" }, summary: "Plano" },
      });
    },
  });
  const found = await client.getIssue("DVT-95");
  assert.equal(found.type, "Test Plan");
  assert.match(
    found.url,
    /^https:\/\/lab\.exemplo\.atlassian\.net\/browse\/DVT-95$/,
  );
  assert.equal(
    urls.filter(
      (url) =>
        url.includes("prod.exemplo") && !url.includes("fields=issuetype"),
    ).length,
    0,
  );
  await client.getIssue("QA-1");
  assert.equal(
    urls.filter((url) => url.includes("QA-1") && url.includes("prod.exemplo"))
      .length,
    0,
  );
  assert.ok(
    urls.some(
      (url) =>
        url.includes("https://lab.exemplo.atlassian.net") &&
        url.includes("QA-1") &&
        url.includes("summary"),
    ),
  );
});

test("chave ausente nos dois sites não baixa a issue completa", async () => {
  const urls = [];
  const client = new JiraClient({
    ...config,
    baseUrl: "https://lab.exemplo.atlassian.net",
    sites: "https://prod.exemplo.atlassian.net",
    fetchImpl: async (url) => {
      urls.push(url);
      return { ok: false, status: 404 };
    },
  });
  await assert.rejects(
    client.getIssueType("DVT-95"),
    /lab\.exemplo\.atlassian\.net e prod\.exemplo\.atlassian\.net/,
  );
  assert.equal(
    urls.every((url) => url.includes("fields=issuetype")),
    true,
  );
});

test("chave presente nos dois sites não é escolhida", async () => {
  const client = new JiraClient({
    ...config,
    baseUrl: "https://lab.exemplo.atlassian.net",
    sites: "https://prod.exemplo.atlassian.net",
    fetchImpl: async () =>
      response({ key: "DVT-95", fields: { issuetype: { name: "Story" } } }),
  });
  await assert.rejects(client.getIssue("DVT-95"), /mais de um site/);
});

test("falha de acesso em um site não esconde a issue encontrada no outro", async () => {
  const client = new JiraClient({
    ...config,
    baseUrl: "https://lab.exemplo.atlassian.net",
    sites: "https://prod.exemplo.atlassian.net",
    fetchImpl: async (url) =>
      url.includes("prod.exemplo")
        ? { ok: false, status: 401 }
        : response({
            key: "DVT-95",
            fields: { issuetype: { name: "Story" }, summary: "História" },
          }),
  });
  assert.equal(
    (await client.getIssue("DVT-95")).url.startsWith(
      "https://lab.exemplo.atlassian.net/",
    ),
    true,
  );
});

test("cloud id não se aplica a vários sites", () => {
  assert.throws(
    () =>
      new JiraClient({
        ...config,
        cloudId: "abc",
        sites: "https://outro.exemplo.atlassian.net",
      }),
    /JIRA_CLOUD_ID/,
  );
});

test("erros de autenticação e limitação não expõem corpo ou token", async () => {
  for (const status of [401, 403, 404, 429, 500]) {
    const client = new JiraClient({
      ...config,
      fetchImpl: async () => ({
        ok: false,
        status,
        text: async () => "fake-token dados privados",
      }),
    });
    await assert.rejects(
      client.getIssue("QA-1"),
      (error) =>
        error.message.includes(String(status)) &&
        !error.message.includes("fake-token"),
    );
  }
});
