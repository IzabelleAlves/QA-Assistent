import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { fileURLToPath } from "node:url";
import { createMcpServer } from "../src/mcp.js";
import { ElicitRequestSchema } from "@modelcontextprotocol/sdk/types.js";

for (const action of [
  "accept",
  "decline",
  "cancel",
  "unchecked",
  "approved",
  "disabled",
]) {
  test(`confirmação MCP de publicação: ${action}`, async () => {
    const events = [];
    const record = {
      hash: "version-1",
      approval: action === "approved" ? { hash: "version-1" } : null,
      draft: {
        storyKey: "QA-1",
        projectKey: "QA",
        tests: [
          {
            steps: [{ action: "Enviar", data: "valor", expectedResult: "OK" }],
          },
        ],
      },
      existing: {},
      target: {},
    };
    const publication = {
      read: async () => record,
      writesEnabled: () => action !== "disabled",
      approve: async (id, hash, method) => {
        assert.equal(hash, record.hash);
        assert.equal(method, "mcp-form");
        events.push("approve");
      },
      publish: async () => {
        events.push("publish");
        return { published: true };
      },
    };
    const server = createMcpServer(() => ({}), publication);
    const client = new Client(
      { name: "confirmation-test", version: "1" },
      { capabilities: { elicitation: { form: {} } } },
    );
    client.setRequestHandler(ElicitRequestSchema, async (request) => {
      events.push("form");
      assert.match(request.params.message, /QA-1/);
      assert.ok(request.params.message.length < 800);
      assert.doesNotMatch(request.params.message, /Expected Result|Enviar/);
      assert.deepEqual(request.params.requestedSchema.properties.confirm.enum, [
        "Sim, publicar",
        "Não publicar",
      ]);
      return {
        action: action === "unchecked" ? "accept" : action,
        content: {
          confirm: action === "accept" ? "Sim, publicar" : "Não publicar",
        },
      };
    });
    const [a, b] = InMemoryTransport.createLinkedPair();
    try {
      await server.connect(b);
      await client.connect(a);
      const result = await client.callTool({
        name: "publish_xray_draft",
        arguments: { draftId: "123e4567-e89b-42d3-a456-426614174000" },
      });
      assert.deepEqual(
        events,
        action === "accept"
          ? ["form", "approve", "publish"]
          : action === "approved"
            ? ["publish"]
            : action === "disabled"
              ? []
              : ["form"],
      );
      assert.equal(Boolean(result.isError), action === "disabled");
    } finally {
      await client.close();
      await server.close();
    }
  });
}

test("cliente MCP lista ferramentas, consulta contexto e recebe erros estruturados", async () => {
  const server = createMcpServer(() => ({
    getIssue: async (key) => {
      if (key === "QA-404") throw new Error("Jira HTTP 404.");
      if (key === "QA-9")
        return {
          key,
          type: "Tarefa",
          description: "Ajustar campo.",
          links: [],
          labels: [],
        };
      return {
        key,
        type: "Story",
        description: "Critério: cupom expirado deve ser rejeitado.",
        links: [],
        labels: [],
      };
    },
    search: async () => ({ issues: [], truncated: false }),
  }));
  const client = new Client({ name: "test", version: "1" });
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  try {
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    assert.match(client.getInstructions(), /linguagem natural/);
    assert.match(client.getInstructions(), /Action.*Data.*Expected Result/);
    const list = await client.listTools();
    assert.deepEqual(list.tools.map((t) => t.name).sort(), [
      "build_test_context",
      "get_issue",
      "search_issues",
    ]);
    const result = await client.callTool({
      name: "build_test_context",
      arguments: { key: "QA-1" },
    });
    assert.equal(JSON.parse(result.content[0].text).story.key, "QA-1");
    assert.match(
      JSON.parse(result.content[0].text).workflowInstructions,
      /Não peça ao usuário que leia ou anexe/,
    );
    assert.match(
      JSON.parse(result.content[0].text).workflowInstructions,
      /somente histórias/,
    );
    assert.ok(JSON.parse(result.content[0].text).impact);
    const refused = await client.callTool({
      name: "build_test_context",
      arguments: { key: "QA-9" },
    });
    assert.equal(refused.isError, true);
    assert.match(refused.content[0].text, /somente histórias/);
    assert.equal(
      (
        await client.callTool({
          name: "get_issue",
          arguments: { key: "QA-404" },
        })
      ).isError,
      true,
    );
    assert.equal(
      (
        await client.callTool({
          name: "get_issue",
          arguments: { key: "../secret" },
        })
      ).isError,
      true,
    );
  } finally {
    await client.close();
    await server.close();
  }
});

test(
  "servidor inicia por stdio e anuncia ferramentas sem consultar Jira",
  { timeout: 15000 },
  async () => {
    const client = new Client({ name: "stdio-smoke-test", version: "1" });
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [fileURLToPath(new URL("../src/server.js", import.meta.url))],
      stderr: "pipe",
    });
    try {
      await client.connect(transport);
      assert.equal((await client.listTools()).tools.length, 7);
    } finally {
      await client.close();
      await transport.close();
    }
  },
);

test("MCP expõe preparação/publicação, mas nenhuma ferramenta de aprovação", async () => {
  let received;
  const publication = {
    prepare: async (draft) => {
      received = draft;
      return { id: "ficticio", draft };
    },
    read: async () => ({ approval: null, hash: "version-1" }),
    writesEnabled: () => true,
    publish: async () => {
      throw new Error(
        "A versão precisa de aprovação pela CLI local antes da publicação.",
      );
    },
  };
  const server = createMcpServer(() => ({}), publication);
  const client = new Client({ name: "publication-test", version: "1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(b);
    await client.connect(a);
    const names = (await client.listTools()).tools.map((t) => t.name);
    assert.equal(names.length, 7);
    assert.equal(
      names.some((n) => n.includes("approve")),
      false,
    );
    const result = await client.callTool({
      name: "prepare_xray_draft",
      arguments: {
        approvedTestIds: ["CT-1"],
        draft: {
          storyKey: "QA-1",
          projectKey: "QA",
          tests: [
            {
              id: "CT-1",
              destination: { mode: "create" },
              title: "Validar teste",
              steps: [
                {
                  action: "O usuário envia o formulário",
                  expectedResult: "OK",
                },
              ],
            },
          ],
        },
      },
    });
    assert.equal(result.isError, undefined);
    assert.equal(received.tests[0].steps[0].data, "");
    const denied = await client.callTool({
      name: "publish_xray_draft",
      arguments: { draftId: "123e4567-e89b-42d3-a456-426614174000" },
    });
    assert.equal(denied.isError, true);
    assert.match(
      denied.content[0].text,
      /confirmação de publicação pela interface/,
    );
  } finally {
    await client.close();
    await server.close();
  }
});
