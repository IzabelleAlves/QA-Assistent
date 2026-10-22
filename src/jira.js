const BASE_FIELDS = ['summary', 'description', 'issuetype', 'status', 'parent', 'issuelinks', 'labels', 'components', 'updated'];

// Conversão textual inicial de Atlassian Document Format; não preserva layout.
export function adfToText(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(adfToText).join('');
  if (value.type === 'text') return value.text ?? '';
  if (value.type === 'hardBreak') return '\n';
  if (value.type === 'mention') return value.attrs?.text ?? '[menção]';
  if (value.type === 'inlineCard') return value.attrs?.url ?? '';
  const content = adfToText(value.content ?? []);
  return content + (['paragraph', 'heading', 'listItem', 'tableRow', 'codeBlock'].includes(value.type) ? '\n' : '');
}

export function normalizeIssue(issue, siteUrl, acceptanceField) {
  const f = issue.fields ?? {};
  return {
    key: issue.key,
    url: `${siteUrl}/browse/${encodeURIComponent(issue.key)}`,
    summary: f.summary ?? '',
    description: adfToText(f.description).trim(),
    acceptanceCriteria: acceptanceField ? adfToText(f[acceptanceField]).trim() : null,
    acceptanceCriteriaSource: acceptanceField || 'Verificar critérios na descrição; campo separado não configurado.',
    type: f.issuetype?.name ?? null,
    status: f.status?.name ?? null,
    parent: f.parent?.key ?? null,
    links: (f.issuelinks ?? []).map(link => ({
      key: (link.outwardIssue ?? link.inwardIssue)?.key,
      relation: link.outwardIssue ? link.type?.outward : link.type?.inward,
    })),
    labels: f.labels ?? [],
    components: (f.components ?? []).map(c => c.name),
    updated: f.updated ?? null,
  };
}

export class JiraClient {
  constructor({ baseUrl, email, token, acceptanceField = '', cloudId = '', fetchImpl = fetch }) {
    if (!baseUrl || !email || !token) throw new Error('Configure JIRA_BASE_URL, JIRA_EMAIL e JIRA_API_TOKEN no .env.');
    const url = new URL(baseUrl);
    if (url.protocol !== 'https:' || !url.hostname.endsWith('.atlassian.net') || url.username || url.password || url.port || url.pathname !== '/' || url.search || url.hash) {
      throw new Error('JIRA_BASE_URL deve ser a origem HTTPS do site Jira Cloud, como https://seu-site.atlassian.net.');
    }
    if (acceptanceField && !/^customfield_\d+$/.test(acceptanceField)) throw new Error('Campo de critérios inválido; use customfield_12345.');
    if (cloudId && !/^[a-f\d-]+$/i.test(cloudId)) throw new Error('JIRA_CLOUD_ID inválido.');
    this.siteUrl = url.origin;
    this.apiBase = cloudId ? `https://api.atlassian.com/ex/jira/${cloudId}` : url.origin;
    this.authorization = `Basic ${Buffer.from(`${email}:${token}`).toString('base64')}`;
    this.acceptanceField = acceptanceField;
    this.fields = [...BASE_FIELDS, ...(acceptanceField ? [acceptanceField] : [])];
    this.fetch = fetchImpl;
  }

  async request(path, body) {
    let response;
    try {
      response = await this.fetch(`${this.apiBase}/rest/api/3/${path}`, {
        method: body ? 'POST' : 'GET',
        headers: { Authorization: this.authorization, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(30000),
        redirect: 'error',
      });
    } catch {
      throw new Error('Falha de conexão com o Jira (rede, redirecionamento ou tempo limite).');
    }
    if (!response.ok) {
      const reasons = { 400: 'Verifique a chave, JQL ou os campos configurados.', 401: 'Verifique as credenciais e o tipo de token.', 403: 'Acesso negado.', 404: 'Recurso inexistente ou indisponível para este usuário.', 429: 'Limite de requisições atingido; tente novamente mais tarde.' };
      throw new Error(`Jira HTTP ${response.status}. ${reasons[response.status] ?? 'Falha na consulta.'}`);
    }
    if (response.status === 204 || response.status === 201 && path === 'issueLink') return {};
    return response.json();
  }

  async getIssue(key) {
    if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(key)) throw new Error('Chave inválida; exemplo: QA-123.');
    const issue = await this.request(`issue/${encodeURIComponent(key)}?fields=${this.fields.join(',')}`);
    return normalizeIssue(issue, this.siteUrl, this.acceptanceField);
  }

  async search(jql, maxPages = 5) {
    if (typeof jql !== 'string' || !jql.trim()) throw new Error('Informe uma consulta JQL.');
    if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > 100) throw new Error('maxPages deve estar entre 1 e 100.');
    const issues = [];
    const seen = new Set();
    let nextPageToken;
    for (let page = 0; page < maxPages; page++) {
      const data = await this.request('search/jql', {
        jql, fields: this.fields, maxResults: 50, ...(nextPageToken ? { nextPageToken } : {}),
      });
      for (const issue of data.issues ?? []) {
        if (!seen.has(issue.key)) {
          seen.add(issue.key);
          issues.push(normalizeIssue(issue, this.siteUrl, this.acceptanceField));
        }
      }
      nextPageToken = data.nextPageToken;
      if (data.isLast === true || !nextPageToken) return { issues, truncated: false, pages: page + 1, jql };
    }
    return { issues, truncated: true, pages: maxPages, jql, warning: 'Limite de páginas atingido. A busca não é exaustiva.' };
  }
}
