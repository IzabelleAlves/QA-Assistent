const valueLines = (value, prefix = '') => {
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([key, child]) => valueLines(child, prefix ? `${prefix} / ${key}` : key));
  return [`${prefix}: ${String(value ?? '—')}`];
};
const steps = list => list.flatMap((s, i) => [
  `Passo ${i + 1}`, `Action: ${s.action}`, `Data: ${s.data || '—'}`,
  `Expected Result: ${s.expectedResult ?? s.result ?? '—'}`, '',
]);

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Texto curto do formulário MCP. A revisão completa fica no chat; o card da IDE não rola nem recebe clique quando a mensagem é longa. */
export function publicationConfirmationMessage(record) {
  const { draft, target = {} } = record;
  const tests = draft.tests ?? [];
  const creates = tests.filter(t => t.destination?.mode !== 'existing').length;
  const updates = tests.length - creates;
  const iterations = tests.reduce((sum, t) => sum + (t.dataset?.rows?.length ?? 1), 0);
  const actions = [];
  if (creates) actions.push(`criar ${plural(creates, 'issue Test', 'issues Test')}`);
  if (updates) actions.push(`atualizar ${plural(updates, 'Test existente', 'Tests existentes')}`);
  const lines = [
    `Publicar ${plural(tests.length, 'teste', 'testes')} na história ${draft.storyKey}?`,
    `Projeto ${draft.projectKey}. ${actions.join(' e ') || 'Nenhum teste no rascunho.'} Iterações planejadas: ${iterations}.`,
  ];
  if (target.testRelationLabel) lines.push(`Relação com a história: ${target.testRelationLabel}.`);
  lines.push('', 'Casos:');
  for (const t of tests.slice(0, 8)) {
    const title = String(t.title || 'sem título').replace(/\s+/g, ' ').slice(0, 72);
    const dest = t.destination?.mode === 'existing' ? `acrescentar em ${t.destination.issueKey}` : 'criar Test';
    const rows = t.dataset?.rows?.length;
    lines.push(`• ${t.id || 'Teste'} — ${title} — ${dest} — ${plural(t.steps?.length ?? 0, 'passo', 'passos')}${rows ? ` — ${plural(rows, 'iteração', 'iterações')}` : ''}`);
  }
  if (tests.length > 8) lines.push(`• e mais ${tests.length - 8} caso(s), já revisados no chat.`);
  lines.push('', 'Escolha Sim, publicar para autorizar a escrita. Os passos completos estão no chat.');
  return lines.join('\n');
}

export function publicationReview(record) {
  const { draft, target = {}, existing = {} } = record;
  const lines = [`História: ${draft.storyKey}`, `Projeto: ${draft.projectKey}`,
    `Jira: ${target.jiraSite ?? 'não informado'}`, `Xray: ${target.xraySite ?? 'não informado'}`,
    `Relação do teste com a história: ${target.testRelationLabel ?? 'não informada'}`, ''];
  for (const t of draft.tests) {
    const before = existing[t.id];
    lines.push(`${t.id ?? 'Teste'} — ${t.title ?? ''}`,
      t.destination?.mode === 'existing' ? `Adicionar passos ao Test ${t.destination.issueKey}. Os passos atuais serão preservados.` : 'Criar uma nova issue Test.',
      `Pré-condições: ${t.preconditions || '—'}`, `Notas: ${t.notes || '—'}`,
      'Critérios:', ...(t.criteria ?? []).map(c => `- ${c}`), 'Fontes:', ...(t.sources ?? []).map(s => `- ${s}`));
    if (before) lines.push(`Título atual: ${before.title}`, 'Passos atuais:', ...steps(before.steps));
    lines.push('Passos a publicar:', ...steps(t.steps));
    if (t.dataset) {
      lines.push(`Dataset: ${t.dataset.rows.length} iterações planejadas.`);
      t.dataset.rows.forEach((row, i) => lines.push(`Iteração ${i + 1}`, ...row.map((v, c) => `${t.dataset.parameters[c]}: ${v || '(vazio)'}`)));
      lines.push('Dataset existente diferente não será sobrescrito.', '');
    }
  }
  if (Object.keys(target.extraFields ?? {}).length) lines.push('Campos adicionais de criação:', ...valueLines(target.extraFields));
  return lines.join('\n');
}
