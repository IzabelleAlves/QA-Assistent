import { compactDataset, datasetCsv, parseDatasetCsv } from "./dataset.js";

// Cliente da API do Xray Cloud: autenticação, Test Manual e dataset.
export class XrayClient {
  // Valida a origem do Xray Cloud e guarda as credenciais do cliente.
  constructor({
    baseUrl = "https://xray.cloud.getxray.app",
    clientId,
    clientSecret,
    fetchImpl = fetch,
  }) {
    const url = new URL(baseUrl);
    const allowed = [
      "xray.cloud.getxray.app",
      "us.xray.cloud.getxray.app",
      "eu.xray.cloud.getxray.app",
      "au.xray.cloud.getxray.app",
    ];
    if (
      url.protocol !== "https:" ||
      !allowed.includes(url.hostname) ||
      url.port ||
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash
    )
      throw new Error("Origem Xray Cloud inválida.");
    if (!clientId || !clientSecret)
      throw new Error(
        "Configure XRAY_CLIENT_ID e XRAY_CLIENT_SECRET localmente.",
      );
    this.baseUrl = url.origin;
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.fetch = fetchImpl;
  }
  // Envia um POST autenticado para a API v2 do Xray.
  async post(path, body, token) {
    let response;
    try {
      response = await this.fetch(`${this.baseUrl}/api/v2/${path}`, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(30000),
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      });
    } catch {
      throw new Error(
        "Xray: falha de rede ou tempo limite; resultado remoto pode ser incerto.",
      );
    }
    if (!response.ok)
      throw new Error(
        `Xray HTTP ${response.status}. Verifique acesso, configuração e limites.`,
      );
    try {
      return await response.json();
    } catch {
      throw new Error(
        "Xray retornou uma resposta inválida; resultado remoto pode ser incerto.",
      );
    }
  }
  // Obtém o token Bearer com o client id e o secret do Xray.
  async authenticate() {
    this.token = await this.post("authenticate", {
      client_id: this.clientId,
      client_secret: this.clientSecret,
    });
    if (typeof this.token !== "string" || !this.token)
      throw new Error("Xray: autenticação não retornou token válido.");
  }
  // Exporta ou importa o CSV do dataset de um Test.
  async datasetRequest(key, form) {
    if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(key))
      throw new Error("Chave de Test inválida.");
    if (!this.token) await this.authenticate();
    let response;
    try {
      response = await this.fetch(
        `${this.baseUrl}/api/v2/dataset/${form ? "import" : "export"}?testIssueKey=${encodeURIComponent(key)}`,
        {
          method: form ? "POST" : "GET",
          redirect: "error",
          signal: AbortSignal.timeout(30000),
          headers: { Authorization: `Bearer ${this.token}` },
          ...(form ? { body: form } : {}),
        },
      );
    } catch {
      throw new Error(
        "Xray dataset: falha de rede; confirme o resultado antes de repetir.",
      );
    }
    if (!form && response.status === 404) return null;
    if (!response.ok)
      throw new Error(
        `Xray dataset HTTP ${response.status}. Verifique acesso e suporte à API.`,
      );
    return response;
  }
  // Lê o dataset atual do Test; devolve null quando ainda não existe.
  async getDataset(key) {
    const response = await this.datasetRequest(key);
    const dataset = response ? parseDatasetCsv(await response.text()) : null;
    return dataset && compactDataset(dataset);
  }
  // Envia o dataset em CSV para o Test. A confirmação fica com quem publica.
  async importDataset(key, dataset) {
    const form = new FormData();
    form.set(
      "file",
      new Blob([datasetCsv(dataset)], { type: "text/csv" }),
      "dataset.csv",
    );
    await this.datasetRequest(key, form);
    // O publicador confirma os valores por uma exportação posterior.
  }
  // Cria um Test Manual no Xray com os campos Jira e os passos informados.
  async createTest(fields, steps) {
    if (!this.token) await this.authenticate();
    const result = await this.post(
      "graphql",
      {
        query:
          'mutation CreateManual($jira: JSON!, $steps: [CreateStepInput]) { createTest(testType: {name: "Manual"}, jira: $jira, steps: $steps) { test { issueId jira(fields: ["key"]) } warnings } }',
        variables: { jira: { fields }, steps },
      },
      this.token,
    );
    // Uma resposta parcial pode ter criado algo: o publicador mantém estado incerto.
    if (result.errors?.length)
      throw new Error(
        "Xray GraphQL recusou ou concluiu parcialmente a operação. Confira campos obrigatórios/permissões; não repetir criação automaticamente.",
      );
    const created = result.data?.createTest;
    const key = created?.test?.jira?.key;
    if (!created?.test?.issueId || !/^[A-Z][A-Z0-9_]*-\d+$/.test(key ?? ""))
      throw new Error(
        "Xray não confirmou a chave criada; reconciliar antes de repetir.",
      );
    return {
      key,
      issueId: created.test.issueId,
      warnings: created.warnings ?? [],
    };
  }
  // Lê o tipo e os passos de um Test já existente.
  async getTest(issueId) {
    if (!this.token) await this.authenticate();
    const result = await this.post(
      "graphql",
      {
        query:
          "query ReadManual($id: String!) { getTest(issueId: $id) { testType { name } steps { action data result } } }",
        variables: { id: issueId },
      },
      this.token,
    );
    if (result.errors?.length || !result.data?.getTest)
      throw new Error("Não foi possível conferir o teste existente no Xray.");
    return result.data.getTest;
  }
  // Acrescenta um passo ao final de um Test Manual existente.
  async addTestStep(issueId, step) {
    if (!this.token) await this.authenticate();
    const result = await this.post(
      "graphql",
      {
        query:
          "mutation AddManualStep($id: String!, $step: CreateStepInput!) { addTestStep(issueId: $id, step: $step) { id } }",
        variables: { id: issueId, step },
      },
      this.token,
    );
    if (result.errors?.length || !result.data?.addTestStep?.id)
      throw new Error("Xray não confirmou a adição do passo.");
    return result.data.addTestStep;
  }
}
