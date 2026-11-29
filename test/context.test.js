import test from "node:test";
import assert from "node:assert/strict";
import { buildTestContext } from "../src/context.js";

const story = {
  key: "QA-1",
  type: "Story",
  links: [{ key: "OTHER-2" }],
  parent: null,
  labels: ["checkout"],
};

test("leituras concorrentes limitadas preservam ordem e isolam falhas", async () => {
  let active = 0,
    peak = 0;
  const keys = Array.from({ length: 9 }, (_, i) => `QA-${i + 2}`);
  const client = {
    getIssue: async (key) => {
      if (key === "QA-1")
        return { ...story, labels: [], links: keys.map((key) => ({ key })) };
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setImmediate(resolve));
      active--;
      if (key === "QA-4") throw new Error("403");
      return { key };
    },
  };
  const result = await buildTestContext(client, "QA-1");
  assert.equal(peak, 4);
  assert.equal(active, 0);
  assert.deepEqual(
    result.related.map((r) => r.issue.key),
    keys.filter((k) => k !== "QA-4"),
  );
  assert.match(result.warnings.join(" "), /QA-4/);
});
test("contexto reúne vínculos e busca entre projetos sem restringir bugs por status", async () => {
  const client = {
    getIssue: async (key) =>
      key === "QA-1" ? story : { key, type: "Bug", status: "Done" },
    search: async (jql) => {
      assert.equal(jql, 'labels in ("checkout") ORDER BY updated DESC');
      return {
        issues: [story, { key: "OTHER-2" }, { key: "OTHER-3" }],
        truncated: false,
      };
    },
  };
  const result = await buildTestContext(client, "QA-1");
  assert.deepEqual(
    result.related.map((r) => r.issue.key),
    ["OTHER-2", "OTHER-3"],
  );
});
test("falha de vínculo não inventa conteúdo e não impede contexto parcial", async () => {
  const client = {
    getIssue: async (key) => {
      if (key !== "QA-1") throw new Error("403");
      return { ...story, labels: [] };
    },
  };
  const result = await buildTestContext(client, "QA-1");
  assert.equal(result.related.length, 0);
  assert.match(result.warnings.join(" "), /Não foi possível/);
});
test("falha na história principal impede geração de contexto", async () => {
  await assert.rejects(
    buildTestContext(
      {
        getIssue: async () => {
          throw new Error("401");
        },
      },
      "QA-1",
    ),
    /401/,
  );
});
test("tipo incompatível é recusado antes de baixar a issue e os vínculos", async () => {
  let fetched = false;
  let searched = false;
  const client = {
    getIssueType: async () => ({ key: "DVT-95", type: "Bug" }),
    getIssue: async () => {
      fetched = true;
      return {
        key: "DVT-95",
        type: "Bug",
        links: [{ key: "DVT-1" }],
        labels: ["checkout"],
      };
    },
    search: async () => {
      searched = true;
      return { issues: [], truncated: false };
    },
  };
  await assert.rejects(buildTestContext(client, "DVT-95"), (error) => {
    assert.match(error.message, /DVT-95/);
    assert.match(error.message, /Bug/);
    return true;
  });
  assert.equal(fetched, false);
  assert.equal(searched, false);
});
test("história confirmada no tipo segue para a consulta completa", async () => {
  const calls = [];
  const client = {
    getIssueType: async (key) => {
      calls.push(`type:${key}`);
      return { key, type: "História" };
    },
    getIssue: async (key) => {
      calls.push(`issue:${key}`);
      return key === "QA-1" ? { ...story, labels: [] } : { key };
    },
  };
  const result = await buildTestContext(client, "QA-1");
  assert.deepEqual(calls, ["type:QA-1", "issue:QA-1", "issue:OTHER-2"]);
  assert.equal(result.story.type, "Story");
});
test("bug não gera contexto de teste nem busca issues relacionadas", async () => {
  let searched = false;
  const client = {
    getIssue: async () => ({
      key: "QA-9",
      type: "Bug",
      links: [{ key: "QA-2" }],
      labels: ["checkout"],
      parent: null,
    }),
    search: async () => {
      searched = true;
      return { issues: [], truncated: false };
    },
  };
  await assert.rejects(buildTestContext(client, "QA-9"), (error) => {
    assert.match(error.message, /QA-9/);
    assert.match(error.message, /Bug/);
    assert.match(error.message, /somente histórias/);
    return true;
  });
  assert.equal(searched, false);
});
test("história em português devolve o levantamento de impacto", async () => {
  const client = {
    getIssue: async (key) =>
      key === "QA-1"
        ? {
            key,
            type: "História",
            summary: "Cupom",
            parent: "QA-10",
            links: [{ key: "QA-3", relation: "blocks" }],
            labels: [],
            components: ["Checkout"],
          }
        : { key, type: "Bug", summary: "Falha no cupom", status: "Done" },
  };
  const result = await buildTestContext(client, "QA-1");
  assert.equal(result.impact.storyKey, "QA-1");
  assert.equal(result.impact.parent, "QA-10");
  assert.deepEqual(result.impact.components, ["Checkout"]);
  assert.deepEqual(
    result.impact.explicit.map((item) => item.key),
    ["QA-10", "QA-3"],
  );
  assert.equal(result.impact.sharedLabel.length, 0);
});
test("limite de relações é respeitado e explícito", async () => {
  const client = {
    getIssue: async (key) =>
      key === "QA-1"
        ? { ...story, links: [{ key: "QA-2" }, { key: "QA-3" }] }
        : { key },
  };
  const result = await buildTestContext(client, "QA-1", { maxRelated: 1 });
  assert.equal(result.related.length, 1);
  assert.match(result.warnings.join(" "), /limite/);
});
