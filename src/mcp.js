import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { buildTestContext } from "./context.js";
import { publicationSummary } from "./publication-review.js";
import { draftSchema } from "./publication-draft.js";
import { workflowInstructions } from "./workflow.js";
import { publishWithConfirmation } from "./publication-confirmation.js";

// Monta o servidor MCP do Assistente de QA e registra as tools de leitura e publicação.
export function createMcpServer(getClient, publication) {
  const server = new McpServer(
    { name: "QA-Assistent", version: "0.1.0" },
    { instructions: workflowInstructions },
  );
  const keySchema = z.string().regex(/^[A-Z][A-Z0-9_]*-\d+$/);
  const annotations = {
    readOnlyHint: true,
    destructiveHint: false,
    openWorldHint: true,
  };
  // Executa uma tool, anexa o resumo de publicação quando há rascunho e devolve erro sem stack.
  const wrap = (handler) => async (args) => {
    try {
      let data = await handler(args);
      if (data?.draft?.tests)
        data = { ...data, publicationSummary: publicationSummary(data) };
      return { content: [{ type: "text", text: JSON.stringify(data) }] };
    } catch (error) {
      // JiraClient sanitiza erros HTTP/rede. Não devolver stack ou configuração.
      const message =
        error instanceof z.ZodError
          ? `Rascunho inválido: ${error.issues.map((issue) => issue.message).join(" ")} Confira campos, limites, IDs únicos e correspondência entre parâmetros dos passos e colunas/linhas do dataset. Cada ID aprovado deve ter seu próprio teste em tests; não transforme casos independentes em steps. O título começa com "Validar", seguido do nome da funcionalidade e do report; cada Action começa com "O usuário".`
          : error instanceof SyntaxError
            ? "Resposta ou configuração em formato inválido."
            : error.message;
      return { isError: true, content: [{ type: "text", text: message }] };
    }
  };
  //lê uma issue do Jira pela chave, sem alterar nada.
  server.registerTool(
    "get_issue",
    {
      description:
        "Consulta uma história/issue do Jira por chave. A descrição contém os critérios de aceitação. Somente leitura.",
      inputSchema: { key: keySchema },
      annotations,
    },
    wrap(({ key }) => getClient().getIssue(key)),
  );
  //busca issues por JQL, com limite de páginas.
  server.registerTool(
    "search_issues",
    {
      description:
        "Busca JQL no site Jira com permissões do usuário. Retorna limites e truncamento; não representa todo o Jira.",
      inputSchema: {
        jql: z.string().min(1).max(4000),
        maxPages: z.number().int().min(1).max(5).default(2),
      },
      annotations,
    },
    wrap(({ jql, maxPages }) => getClient().search(jql, maxPages)),
  );
  //monta o contexto da história e o levantamento de impacto para gerar testes.
  server.registerTool(
    "build_test_context",
    {
      description:
        "Consulta exatamente a chave informada para criar testes. Se houver mais de um site configurado, lê o tipo nos dois em paralelo e segue só no site em que a chave existe. Se não for história (Story ou História), recusa na hora, sem baixar descrição, vínculos ou rótulos. Quando for história, devolve o levantamento de impacto nesse site: pai, vínculos e issues de rótulo compartilhado. Sem filtro de projeto/status nas issues relacionadas. Respeite avisos e cite fontes. Um 404 significa que a chave não está em nenhum site configurado; não procure outro ambiente.",
      inputSchema: {
        key: keySchema,
        maxRelated: z.number().int().min(1).max(30).default(12),
      },
      annotations,
    },
    wrap(async ({ key, maxRelated }) => ({
      ...(await buildTestContext(getClient(), key, { maxRelated })),
      workflowInstructions,
    })),
  );
  if (publication) {
    //lê um Test Manual do Xray (passos, dataset e histórias de origem) para reaproveitar.
    server.registerTool(
      "get_xray_test",
      {
        description:
          "Lê Test Manual existente, descrição/pré-condições, passos, dataset e vínculos para avaliar reaproveitamento. Retorna chave, título original e histórias de origem. Se o usuário indicar Test X para reaproveitar, consulte diretamente X e preserve essa chave no vínculo à história alvo. Reaproveitar nunca significa usar como base para criar outro Test.",
        inputSchema: { key: keySchema },
        annotations,
      },
      wrap(({ key }) => publication.inspectTest(key)),
    );
    //valida os testes aprovados e grava o rascunho local, sem escrever no Jira.
    server.registerTool(
      "prepare_xray_draft",
      {
        description:
          'Prepare somente os cenários selecionados pelo QA, após esclarecer dúvidas relevantes com as respostas do PO trazidas pelo usuário. Um pedido explícito de reaproveitar Test X na história Y já define destino e ação: use reuse com X e história Y, sem perguntar criar ou usar como base. Complementares necessários devem ser propostos separadamente. Sempre mostre contagens de novos e reaproveitados e lista completa dos reaproveitados com histórias de origem. Exige destination por teste: create, existing (adicionar passos) ou reuse com issueKey (somente vincular, steps vazio e sem dataset novo). Antes de criar, busque testes anteriores e confira candidatos com get_xray_test; reutilize os equivalentes selecionados. O título começa com "Validar" e o nome da funcionalidade e, nos testes novos, inclui o nome do report ("nos reports" quando forem vários); informe os nomes em reports. Cada action começa com "O usuário". Na criação, a issue recebe a label AI. Salva versão para confirmação humana; reuse apenas vincula a mesma issue e existing adiciona passos por solicitação explícita. Não escreve no Jira. Nunca escolha destino nem aprove pelo usuário.',
        inputSchema: {
          draft: draftSchema,
          approvedTestIds: z
            .array(z.string().regex(/^[A-Za-z0-9_-]{1,60}$/))
            .min(1)
            .max(30)
            .describe(
              "Exatamente os IDs dos casos atualmente selecionados e aprovados pelo QA. Pode ser um subconjunto dos propostos: se escolheu somente CT-02, envie apenas CT-02 e seu teste. Cada ID deve ter um item próprio em draft.tests. Oito casos independentes = oito Tests. Linhas de dataset são iterações de um caso e não recebem IDs separados.",
            ),
        },
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          openWorldHint: true,
        },
      },
      wrap(({ draft, approvedTestIds }) =>
        publication.prepare(draft, approvedTestIds),
      ),
    );
    //consulta o rascunho salvo, a aprovação e o andamento da publicação.
    server.registerTool(
      "get_xray_publication",
      {
        description:
          "Consulta rascunho, aprovação e resultados de criação/vínculo persistidos localmente.",
        inputSchema: { draftId: z.string().uuid() },
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      wrap(({ draftId }) => publication.read(draftId)),
    );
    //pede confirmação humana e publica o rascunho no Jira/Xray.
    server.registerTool(
      "publish_xray_draft",
      {
        description:
          "Publica o rascunho escolhido: reutiliza aprovação existente ou solicita confirmação humana por formulário na IDE. Cria Test, acrescenta passos quando explicitamente solicitado, ou reaproveita Test com mode=reuse sem alterar conteúdo, e verifica vínculo à história. Use mesmo ID para retomar. Não aprove pelo usuário. Se formulário indisponível, retorna comando de aprovação alternativo.",
        inputSchema: { draftId: z.string().uuid() },
        annotations: {
          readOnlyHint: false,
          destructiveHint: true,
          openWorldHint: true,
        },
      },
      wrap(({ draftId }) =>
        publishWithConfirmation(publication, server.server, draftId),
      ),
    );
  }
  return server;
}
