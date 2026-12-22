import test from "node:test";
import assert from "node:assert/strict";
import {
  publicationConfirmationMessage,
  publicationReview,
} from "../src/publication-review.js";

test("revisão legível preserva destino, passos, fontes e todas as linhas sem JSON interno", () => {
  const message = publicationReview({
    id: "uuid-interno",
    hash: "hash-interno",
    target: {
      jiraSite: "https://example.atlassian.net",
      xraySite: "https://xray.cloud.getxray.app",
      identity: "identidade-interna",
      extraFields: { priority: { name: "High" } },
    },
    draft: {
      storyKey: "QA-1",
      projectKey: "QA",
      tests: [
        {
          id: "CT-1",
          title: "Relatórios",
          destination: { mode: "existing", issueKey: "QA-2" },
          preconditions: "Usuário autenticado",
          notes: "Esclarecido pelo PO",
          criteria: ["CA-1"],
          sources: ["QA-1"],
          steps: [
            {
              action: "Abrir ${relatorio}",
              data: "",
              expectedResult: "Tela aberta",
            },
          ],
          dataset: {
            parameters: ["relatorio"],
            rows: [["Lista A"], ["Lista B"]],
          },
        },
      ],
    },
    existing: {
      "CT-1": {
        title: "Título anterior",
        steps: [
          { action: "Entrar", data: "Usuário", result: "Sessão iniciada" },
        ],
      },
    },
  });
  for (const value of [
    "QA-1",
    "QA-2",
    "CA-1",
    "Esclarecido pelo PO",
    "Sessão iniciada",
    "Tela aberta",
    "Lista A",
    "Lista B",
    "priority / name: High",
  ])
    assert.ok(message.includes(value));
  for (const value of [
    "uuid-interno",
    "hash-interno",
    "identidade-interna",
    '"expectedResult"',
    '"destination"',
  ])
    assert.ok(!message.includes(value));
});

test("formulário de publicação resume casos e omite passos, notas e dataset", () => {
  const tests = Array.from({ length: 10 }, (_, i) => ({
    id: `CT-${i + 1}`,
    title: `Caso ${i + 1}`,
    destination: { mode: "create" },
    notes: "nota longa que não deve aparecer no formulário",
    steps: [
      {
        action: `Ação secreta ${i}`,
        data: "dado secreto",
        expectedResult: "resultado secreto",
      },
    ],
    dataset: { parameters: ["relatorio"], rows: [["Lista secreta"]] },
  }));
  tests[0].destination = { mode: "existing", issueKey: "QA-9" };
  const message = publicationConfirmationMessage({
    draft: { storyKey: "QA-1", projectKey: "QA", tests },
    target: { testRelationLabel: "tests" },
  });
  assert.match(message, /QA-1/);
  assert.match(message, /QA-9 — Caso 1/);
  assert.match(message, /CT-10 — Caso 10/);
  assert.doesNotMatch(
    message,
    /Ação secreta|dado secreto|resultado secreto|nota longa|Lista secreta|tests/,
  );
  assert.ok(message.length < 900);
});

test("revisão mostra os valores combinatórios e o total, sem listar combinações", () => {
  const record = {
    draft: {
      storyKey: "QA-1",
      projectKey: "QA",
      tests: [
        {
          id: "CT-1",
          title: "Validar",
          steps: [],
          dataset: {
            parameters: ["idioma"],
            rows: [["PT-BR"], ["ENG"]],
            combinatorial: [{ name: "relatorio", values: ["A", "B", "C"] }],
          },
        },
      ],
    },
  };
  const review = publicationReview(record);
  assert.match(review, /6 iterações planejadas, geradas pelo Xray/);
  assert.match(review, /Parâmetro combinatório relatorio: A, B, C/);
  assert.match(review, /Linha 2\nidioma: ENG/);
  assert.doesNotMatch(review, /Linha 3|Iteração/);
  assert.match(publicationConfirmationMessage(record), /6 iterações/);
});

test("revisão distingue reaproveitamento de criação e adição de passos", () => {
  const record = {
    draft: {
      storyKey: "QA-1",
      projectKey: "QA",
      tests: [
        {
          id: "CT-1",
          title: "Validar relatório",
          destination: { mode: "reuse", issueKey: "QA-2" },
          steps: [],
        },
      ],
    },
    existing: {
      "CT-1": {
        title: "Relatório original",
        steps: [],
        dataset: { parameters: ["nome"], rows: [["A"], ["B"]] },
      },
    },
  };
  const message = publicationConfirmationMessage(record);
  assert.match(message, /reaproveitar 1 Test existente \(somente vínculo\)/);
  assert.match(message, /QA-2/);
  assert.match(message, /2 iterações/);
  assert.doesNotMatch(message, /criar|atualizar/);
  const review = publicationReview(record);
  assert.match(review, /sem alterar passos, dataset ou metadados/);
  assert.match(review, /nome: B/);
  assert.doesNotMatch(review, /Passos a publicar/);
});

test("lista completa mantém origem e chave de todos os reaproveitados sem truncamento", () => {
  const tests = Array.from({ length: 14 }, (_, i) => ({
    id: `CT-${i}`,
    title: "Teste original",
    destination: { mode: "reuse", issueKey: `QA-${i + 20}` },
    steps: [],
  }));
  const existing = Object.fromEntries(
    tests.map((t) => [
      t.id,
      {
        title: t.title,
        steps: [],
        originStories: [{ key: "QA-2" }, { key: "QA-3" }],
      },
    ]),
  );
  const record = {
    draft: { storyKey: "QA-1", projectKey: "QA", tests },
    existing,
    target: { jiraSite: "https://example.atlassian.net" },
  };
  for (const text of [
    publicationReview(record),
    publicationConfirmationMessage(record),
  ]) {
    assert.match(text, /0 testes devem ser criados/);
    assert.match(text, /14 testes devem ser reaproveitados/);
    for (const t of tests)
      assert.ok(
        text.includes(
          `[${t.destination.issueKey}](https://example.atlassian.net/browse/${t.destination.issueKey})`,
        ),
      );
    assert.match(
      text,
      /\[QA-2\]\(https:\/\/example.atlassian.net\/browse\/QA-2\)/,
    );
    assert.match(text, /\[QA-3\]/);
    assert.doesNotMatch(text, /e mais/);
  }
});
