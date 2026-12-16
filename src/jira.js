const BASE_FIELDS = [
  "summary",
  "description",
  "issuetype",
  "status",
  "parent",
  "issuelinks",
  "labels",
  "components",
  "updated",
];

// Converte a descrição Atlassian Document Format em texto simples.
export function adfToText(value) {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(adfToText).join("");
  if (value.type === "text") return value.text ?? "";
  if (value.type === "hardBreak") return "\n";
  if (value.type === "mention") return value.attrs?.text ?? "[menção]";
  if (value.type === "inlineCard") return value.attrs?.url ?? "";
  const content = adfToText(value.content ?? []);
  return (
    content +
    (["paragraph", "heading", "listItem", "tableRow", "codeBlock"].includes(
      value.type,
    )
      ? "\n"
      : "")
  );
}

const STORY_TYPES = new Set([
  "story",
  "historia",
  "user story",
  "historia de usuario",
]);

// Indica se o tipo da issue é história (Story, História ou equivalente).
export function isStoryType(type) {
  const normalized = String(type ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
  return STORY_TYPES.has(normalized);
}

// Recusa a criação de testes quando a issue não é uma história.
export function assertStoryIssue(issue) {
  if (isStoryType(issue?.type)) return issue;
  const shown = String(issue?.type ?? "").trim() || "não identificado";
  const key = issue?.key ?? "a issue informada";
  throw new Error(
    `Não é possível criar testes para ${key}: o tipo é "${shown}". Este assistente aceita somente histórias.`,
  );
}

// Reduz a issue da API do Jira aos campos usados na análise de testes.
export function normalizeIssue(issue, siteUrl, acceptanceField) {
  const f = issue.fields ?? {};
  return {
    key: issue.key,
    url: `${siteUrl}/browse/${encodeURIComponent(issue.key)}`,
    summary: f.summary ?? "",
    description: adfToText(f.description).trim(),
    acceptanceCriteria: acceptanceField
      ? adfToText(f[acceptanceField]).trim()
      : null,
    acceptanceCriteriaSource:
      acceptanceField ||
      "Verificar critérios na descrição; campo separado não configurado.",
    type: f.issuetype?.name ?? null,
    status: f.status?.name ?? null,
    parent: f.parent?.key ?? null,
    links: (f.issuelinks ?? []).map((link) => ({
      key: (link.outwardIssue ?? link.inwardIssue)?.key,
      relation: link.outwardIssue ? link.type?.outward : link.type?.inward,
    })),
    labels: f.labels ?? [],
    components: (f.components ?? []).map((c) => c.name),
    updated: f.updated ?? null,
  };
}

// Aceita somente a origem HTTPS de um site Jira Cloud.
export function siteOrigin(value) {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    !url.hostname.endsWith(".atlassian.net") ||
    url.username ||
    url.password ||
    url.port ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "JIRA_BASE_URL deve ser a origem HTTPS do site Jira Cloud, como https://seu-site.atlassian.net.",
    );
  }
  return url.origin;
}

// Junta a URL principal e as URLs extras, sem repetir o mesmo site.
function siteOrigins(baseUrl, sites) {
  const origins = [];
  const raw = [
    baseUrl,
    ...(Array.isArray(sites) ? sites : String(sites ?? "").split(",")),
  ];
  for (const item of raw) {
    const trimmed = String(item ?? "").trim();
    if (!trimmed) continue;
    const origin = siteOrigin(trimmed);
    if (!origins.includes(origin)) origins.push(origin);
  }
  if (!origins.length)
    throw new Error(
      "Configure JIRA_BASE_URL, JIRA_EMAIL e JIRA_API_TOKEN no .env.",
    );
  return origins;
}

// Junta os hosts dos sites numa frase, para mensagens de erro.
const hostList = (sites) => {
  const hosts = sites.map((site) => new URL(site).host);
  return hosts.length === 1
    ? hosts[0]
    : `${hosts.slice(0, -1).join(", ")} e ${hosts.at(-1)}`;
};

// Lê do ambiente as opções usadas para criar o cliente Jira.
export function jiraOptionsFromEnv(env = process.env) {
  return {
    baseUrl: env.JIRA_BASE_URL,
    sites: env.JIRA_SITE_URLS,
    email: env.JIRA_EMAIL,
    token: env.JIRA_API_TOKEN,
    acceptanceField: env.JIRA_ACCEPTANCE_FIELD,
    cloudId: env.JIRA_CLOUD_ID,
  };
}

// Cliente de leitura e escrita da API REST do Jira Cloud.
export class JiraClient {
  // Valida credenciais e sites e prepara a autenticação Basic da API.
  constructor({
    baseUrl,
    sites,
    email,
    token,
    acceptanceField = "",
    cloudId = "",
    fetchImpl = fetch,
  }) {
    if (!baseUrl || !email || !token)
      throw new Error(
        "Configure JIRA_BASE_URL, JIRA_EMAIL e JIRA_API_TOKEN no .env.",
      );
    this.sites = siteOrigins(baseUrl, sites);
    if (acceptanceField && !/^customfield_\d+$/.test(acceptanceField))
      throw new Error("Campo de critérios inválido; use customfield_12345.");
    if (cloudId && !/^[a-f\d-]+$/i.test(cloudId))
      throw new Error("JIRA_CLOUD_ID inválido.");
    if (cloudId && this.sites.length > 1)
      throw new Error(
        "JIRA_CLOUD_ID vale para um único site. Com vários sites, deixe JIRA_CLOUD_ID vazio.",
      );
    this.siteUrl = this.sites[0];
    this.apiBase = cloudId
      ? `https://api.atlassian.com/ex/jira/${cloudId}`
      : this.sites[0];
    this.pinned = false;
    this.authorization = `Basic ${Buffer.from(`${email}:${token}`).toString("base64")}`;
    this.acceptanceField = acceptanceField;
    this.fields = [
      ...BASE_FIELDS,
      ...(acceptanceField ? [acceptanceField] : []),
    ];
    this.fetch = fetchImpl;
  }

  // Garante que a chave tem o formato PROJETO-123.
  assertKey(key) {
    if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(key))
      throw new Error("Chave inválida; exemplo: QA-123.");
  }

  // Descobre em qual site configurado a chave existe e passa a usar só esse site.
  async locate(key) {
    this.assertKey(key);
    if (this.pinned) return { key, type: this.activeType, site: this.siteUrl };
    if (this.sites.length === 1) {
      const issue = await this.request(
        `issue/${encodeURIComponent(key)}?fields=issuetype`,
      );
      this.pinned = true;
      this.activeType = issue.fields?.issuetype?.name ?? null;
      return {
        key: issue.key ?? key,
        type: this.activeType,
        site: this.siteUrl,
      };
    }
    const results = await Promise.all(
      this.sites.map(async (site) => {
        try {
          const issue = await this.request(
            `issue/${encodeURIComponent(key)}?fields=issuetype`,
            undefined,
            site,
          );
          return {
            ok: true,
            site,
            key: issue.key ?? key,
            type: issue.fields?.issuetype?.name ?? null,
          };
        } catch (error) {
          return { ok: false, site, error };
        }
      }),
    );
    const found = results.filter((result) => result.ok);
    if (found.length === 1) {
      this.apiBase = found[0].site;
      this.siteUrl = found[0].site;
      this.pinned = true;
      this.activeType = found[0].type;
      return { key: found[0].key, type: found[0].type, site: found[0].site };
    }
    if (found.length > 1)
      throw new Error(
        `A chave ${key} existe em mais de um site: ${hostList(found.map((result) => result.site))}. A consulta não escolhe entre eles.`,
      );
    const failure = results.find(
      (result) => !/HTTP 404/.test(result.error.message),
    );
    if (failure)
      throw new Error(
        `${failure.error.message} Site ${new URL(failure.site).host}.`,
      );
    throw new Error(
      `Jira HTTP 404. Recurso inexistente ou indisponível para este usuário nos sites ${hostList(this.sites)}.`,
    );
  }

  // Chama a API REST do Jira e traduz falhas de rede e HTTP em mensagens sem segredo.
  async request(path, body, base) {
    if (base === undefined && !this.pinned && this.sites.length > 1) {
      const match = /^issue\/([A-Z][A-Z0-9_]*-\d+)/.exec(path);
      if (match) await this.locate(match[1]);
    }
    const root = base ?? this.apiBase;
    let response;
    try {
      response = await this.fetch(`${root}/rest/api/3/${path}`, {
        method: body ? "POST" : "GET",
        headers: {
          Authorization: this.authorization,
          Accept: "application/json",
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(30000),
        redirect: "error",
      });
    } catch {
      throw new Error(
        "Falha de conexão com o Jira (rede, redirecionamento ou tempo limite).",
      );
    }
    if (!response.ok) {
      const reasons = {
        400: "Verifique a chave, JQL ou os campos configurados.",
        401: "Verifique as credenciais e o tipo de token.",
        403: "Acesso negado.",
        404: "Recurso inexistente ou indisponível para este usuário.",
        429: "Limite de requisições atingido; tente novamente mais tarde.",
      };
      throw new Error(
        `Jira HTTP ${response.status}. ${reasons[response.status] ?? "Falha na consulta."}`,
      );
    }
    if (
      response.status === 204 ||
      (response.status === 201 && path === "issueLink")
    )
      return {};
    return response.json();
  }

  // Busca a issue completa e devolve os campos normalizados.
  async getIssue(key) {
    this.assertKey(key);
    if (this.sites.length > 1 && !this.pinned) await this.locate(key);
    const issue = await this.request(
      `issue/${encodeURIComponent(key)}?fields=${this.fields.join(",")}`,
    );
    return normalizeIssue(issue, this.siteUrl, this.acceptanceField);
  }

  // Lê só o tipo da issue, para recusar bug, tarefa ou épico antes da consulta completa.
  async getIssueType(key) {
    const found = await this.locate(key);
    return { key: found.key, type: found.type };
  }

  // Executa uma busca JQL paginada e avisa quando o resultado foi truncado.
  async search(jql, maxPages = 5) {
    if (typeof jql !== "string" || !jql.trim())
      throw new Error("Informe uma consulta JQL.");
    if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > 100)
      throw new Error("maxPages deve estar entre 1 e 100.");
    const issues = [];
    const seen = new Set();
    let nextPageToken;
    for (let page = 0; page < maxPages; page++) {
      const data = await this.request("search/jql", {
        jql,
        fields: this.fields,
        maxResults: 50,
        ...(nextPageToken ? { nextPageToken } : {}),
      });
      for (const issue of data.issues ?? []) {
        if (!seen.has(issue.key)) {
          seen.add(issue.key);
          issues.push(
            normalizeIssue(issue, this.siteUrl, this.acceptanceField),
          );
        }
      }
      nextPageToken = data.nextPageToken;
      if (data.isLast === true || !nextPageToken)
        return { issues, truncated: false, pages: page + 1, jql };
    }
    return {
      issues,
      truncated: true,
      pages: maxPages,
      jql,
      warning: "Limite de páginas atingido. A busca não é exaustiva.",
    };
  }
}
