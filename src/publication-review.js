const valueLines = (value, prefix = '') => {
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([key, child]) => valueLines(child, prefix ? `${prefix} / ${key}` : key));
  return [`${prefix}: ${String(value ?? '—')}`];
};
const steps = list => list.flatMap((s, i) => [
  `Passo ${i + 1}`, `Action: ${s.action}`, `Data: ${s.data || '—'}`,
  `Expected Result: ${s.expectedResult ?? s.result ?? '—'}`, '',
]);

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
