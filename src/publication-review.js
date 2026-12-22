import { countIterations } from "./dataset.js";

// Converte um objeto de campos extras em linhas legíveis para a revisão.
const valueLines = (value, prefix = "") => {
  if (value && typeof value === "object")
    return Object.entries(value).flatMap(([key, child]) =>
      valueLines(child, prefix ? `${prefix} / ${key}` : key),
    );
  return [`${prefix}: ${String(value ?? "—")}`];
};
// Formata a lista de passos para o texto de revisão.
const steps = (list) =>
  list.flatMap((s, i) => [
    `Passo ${i + 1}`,
    `Action: ${s.action}`,
    `Data: ${s.data ?? ""}`,
    `Expected Result: ${s.expectedResult ?? s.result ?? ""}`,
    "",
  ]);

// Escolhe o singular ou o plural conforme a quantidade.
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Lista o dataset. Os combinatórios mostram só os valores, sem repetir combinações.
const datasetLines = (dataset) => {
  const combinatorial = dataset.combinatorial ?? [];
  const total = countIterations(dataset);
  return [
    `Dataset: ${total} iterações planejadas${combinatorial.length ? ", geradas pelo Xray ao combinar os valores" : ""}.`,
    ...combinatorial.map(
      (c) => `Parâmetro combinatório ${c.name}: ${c.values.join(", ")}`,
    ),
    ...dataset.rows.flatMap((row, i) => [
      `${combinatorial.length ? "Linha" : "Iteração"} ${i + 1}`,
      ...row.map((v, c) => `${dataset.parameters[c]}: ${v || "(vazio)"}`),
    ]),
  ];
};

// Texto curto do formulário MCP: o que será criado, atualizado ou reaproveitado.
export function publicationConfirmationMessage(record) {
  const { draft } = record;
  const tests = draft.tests ?? [];
  const creates = tests.filter(
    (t) => !t.destination || t.destination.mode === "create",
  ).length;
  const updates = tests.filter(
    (t) => t.destination?.mode === "existing",
  ).length;
  const reuses = tests.filter((t) => t.destination?.mode === "reuse").length;
  const iterations = tests.reduce((sum, t) => {
    const dataset =
      t.destination?.mode === "reuse"
        ? record.existing?.[t.id]?.dataset
        : t.dataset;
    return sum + (dataset ? countIterations(dataset) : 1);
  }, 0);
  const actions = [];
  if (creates)
    actions.push(`criar ${plural(creates, "issue Test", "issues Test")}`);
  if (updates)
    actions.push(
      `atualizar ${plural(updates, "Test existente", "Tests existentes")}`,
    );
  if (reuses)
    actions.push(
      `reaproveitar ${plural(reuses, "Test existente", "Tests existentes")} (somente vínculo)`,
    );
  const lines = [
    `${actions.join(" e ") || "Publicar"} na história ${draft.storyKey}?`,
    `Projeto ${draft.projectKey}. ${plural(iterations, "iteração", "iterações")}.`,
    "",
  ];
  lines.push(publicationSummary(record).text);
  lines.push("", "Sim, publicar autoriza a escrita.");
  return lines.join("\n");
}

// Monta a revisão completa do rascunho: destino, passos atuais e passos a publicar.
export function publicationReview(record) {
  const { draft, target = {}, existing = {} } = record;
  const lines = [
    `História: ${draft.storyKey}`,
    `Projeto: ${draft.projectKey}`,
    `Jira: ${target.jiraSite ?? "não informado"}`,
    `Xray: ${target.xraySite ?? "não informado"}`,
    `Relação do teste com a história: ${target.testRelationLabel ?? "não informada"}`,
    "",
    publicationSummary(record).text,
    "",
  ];
  for (const t of draft.tests) {
    const before = existing[t.id];
    lines.push(
      `${t.id ?? "Teste"} — ${t.title ?? ""}`,
      t.destination?.mode === "reuse"
        ? `Reaproveitar Test ${t.destination.issueKey}: somente vínculo, sem alterar passos, dataset ou metadados.`
        : t.destination?.mode === "existing"
          ? `Adicionar passos ao Test ${t.destination.issueKey}. Os passos atuais serão preservados.`
          : "Criar uma nova issue Test.",
      ...(t.reports?.length ? [`Reports: ${t.reports.join(", ")}`] : []),
      `Pré-condições: ${t.preconditions || "—"}`,
      `Notas: ${t.notes || "—"}`,
      "Critérios:",
      ...(t.criteria ?? []).map((c) => `- ${c}`),
      "Fontes:",
      ...(t.sources ?? []).map((s) => `- ${s}`),
    );
    if (before)
      lines.push(
        `Título atual: ${before.title}`,
        "Passos atuais:",
        ...steps(before.steps),
      );
    if (t.destination?.mode !== "reuse")
      lines.push("Passos a publicar:", ...steps(t.steps));
    const dataset =
      t.destination?.mode === "reuse" ? before?.dataset : t.dataset;
    if (dataset) {
      lines.push(
        ...datasetLines(dataset),
        "Dataset existente diferente não será sobrescrito.",
        "",
      );
    }
  }
  if (Object.keys(target.extraFields ?? {}).length)
    lines.push(
      "Campos adicionais de criação:",
      ...valueLines(target.extraFields),
    );
  return lines.join("\n");
}

// Resume quantos testes criar, reaproveitar ou atualizar, com origem e história alvo.
export function publicationSummary(record) {
  const { draft, existing = {}, target = {} } = record;
  const reference = (key) =>
    target.jiraSite
      ? "[" + key + "](" + target.jiraSite + "/browse/" + key + ")"
      : key;
  const creates = draft.tests.filter(
    (t) => !t.destination || t.destination.mode === "create",
  );
  const reused = draft.tests
    .filter((t) => t.destination?.mode === "reuse")
    .map((t) => ({
      id: t.id,
      issueKey: t.destination.issueKey,
      title: existing[t.id]?.title ?? t.title,
      originStories: existing[t.id]?.originStories ?? [],
      targetStoryKey: draft.storyKey,
    }));
  const updates = draft.tests.filter((t) => t.destination?.mode === "existing");
  const lines = [creates.length + " testes devem ser criados."];
  for (const t of creates) lines.push((t.id ?? "Teste") + " — " + t.title);
  lines.push(
    "",
    reused.length +
      " testes devem ser reaproveitados (vínculo direto da mesma issue).",
  );
  for (const t of reused) {
    const origins = t.originStories.length
      ? t.originStories.map((o) => reference(o.key)).join(", ")
      : "não identificada nos vínculos consultados";
    lines.push(
      reference(t.issueKey) +
        " — " +
        t.title +
        " | História(s) de origem: " +
        origins +
        " | História alvo: " +
        reference(draft.storyKey) +
        " | Preservar chave e vínculos originais.",
    );
  }
  if (updates.length) {
    lines.push(
      "",
      updates.length +
        " testes receberão passos adicionais (alteração explícita).",
    );
    for (const t of updates)
      lines.push(reference(t.destination.issueKey) + " — " + t.title);
  }
  return {
    createCount: creates.length,
    reuseCount: reused.length,
    reused,
    text: lines.join("\n"),
  };
}
