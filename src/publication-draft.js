import { z } from "zod";
import { datasetNames, datasetSchema } from "./dataset.js";

// Formato de chave Jira aceito nos rascunhos, por exemplo SCRUM-32.
export const issueKeySchema = z.string().regex(/^[A-Z][A-Z0-9_]*-\d+$/);
const key = issueKeySchema;
const text = z.string().trim().min(1).max(10000);
const actionText = text.refine(
  (value) => /^O usuário\s+\S/u.test(value),
  'Cada Action deve começar com "O usuário".',
);
// Valida o rascunho: destinos, títulos, passos, dataset e IDs aprovados.
export const draftSchema = z
  .object({
    storyKey: key,
    projectKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
    approvedTestIds: z
      .array(z.string().regex(/^[A-Za-z0-9_-]{1,60}$/))
      .min(1)
      .max(30)
      .optional(),
    tests: z
      .array(
        z
          .object({
            id: z.string().regex(/^[A-Za-z0-9_-]{1,60}$/),
            destination: z.discriminatedUnion("mode", [
              z.object({ mode: z.literal("create") }).strict(),
              z.object({ mode: z.literal("existing"), issueKey: key }).strict(),
              z.object({ mode: z.literal("reuse"), issueKey: key }).strict(),
            ]),
            title: z.string().trim().min(1).max(200),
            reports: z
              .array(z.string().trim().min(1).max(120))
              .max(50)
              .default([])
              .describe(
                'Nomes dos reports cobertos pelo teste. Obrigatório em create. Com um report, o título contém esse nome; com vários, o título contém "nos reports" e a descrição publicada lista todos.',
              ),
            preconditions: z.string().max(10000).default(""),
            notes: z.string().max(10000).default(""),
            criteria: z.array(text).max(50).default([]),
            sources: z.array(text).max(50).default([]),
            dataset: datasetSchema.optional(),
            steps: z
              .array(
                z
                  .object({
                    action: actionText,
                    data: z.string().max(10000).default(""),
                    expectedResult: text,
                  })
                  .strict(),
              )
              .max(100)
              .default([]),
          })
          .strict(),
      )
      .min(1)
      .max(30),
  })
  .strict()
  .refine(
    (d) =>
      d.tests.every(
        (t) => t.destination.mode === "reuse" || /^Validar\s+\S/u.test(t.title),
      ),
    'O título deve começar com "Validar" seguido do nome da funcionalidade.',
  )
  .refine(
    (d) =>
      d.tests.every((t) =>
        t.destination.mode === "reuse"
          ? t.steps.length === 0 && !t.dataset
          : t.steps.length > 0,
      ),
    "Reaproveitamento exige steps vazio e nenhum dataset novo; criar/adicionar exige passos.",
  )
  .refine(
    (d) =>
      d.tests.every((t) => {
        const refs = t.steps.flatMap((s) =>
          [
            ...[s.action, s.data, s.expectedResult]
              .join("\n")
              .matchAll(/\$\{([^}]+)\}/g),
          ].map((m) => m[1]),
        );
        const names = t.dataset ? datasetNames(t.dataset) : [];
        return (
          refs.every((p) => names.includes(p)) &&
          names.every((p) => refs.includes(p))
        );
      }),
    "Parâmetros dos passos e colunas do dataset devem corresponder; informe todas as linhas.",
  )
  .refine(
    (d) => new Set(d.tests.map((t) => t.id)).size === d.tests.length,
    "IDs de testes devem ser únicos.",
  )
  .refine(
    (d) =>
      !d.approvedTestIds ||
      (new Set(d.approvedTestIds).size === d.approvedTestIds.length &&
        d.approvedTestIds.length === d.tests.length &&
        d.approvedTestIds.every((id) => d.tests.some((t) => t.id === id))),
    "Cada teste aprovado deve corresponder a exatamente um item em tests, com o mesmo ID. Não agrupe casos em steps.",
  )
  .refine((d) => {
    const keys = d.tests
      .filter((t) => t.destination.mode !== "create")
      .map((t) => t.destination.issueKey);
    return new Set(keys).size === keys.length && !keys.includes(d.storyKey);
  }, "Cada Test existente recebe um único caso; a história não pode ser usada como Test.");

// Exige o report no título dos testes novos. Fica fora do schema para que
// rascunhos salvos antes desta regra ainda possam ser lidos e retomados.
export function assertReportTitles(draft) {
  const normalize = (value) =>
    value.normalize("NFC").replace(/\s+/g, " ").toLowerCase();
  for (const t of draft.tests) {
    if (t.destination.mode !== "create") continue;
    if (!t.reports.length)
      throw new Error(
        `Informe em reports o report coberto por ${t.id}. Se a história não disser qual é, pergunte ao QA.`,
      );
    const single = t.reports.length === 1;
    const expected = single ? t.reports[0] : "nos reports";
    if (!normalize(t.title).includes(normalize(expected)))
      throw new Error(
        single
          ? `O título de ${t.id} deve conter o nome do report, por exemplo "Validar credenciais no ${expected}".`
          : `${t.id} cobre vários reports: o título deve conter "nos reports", por exemplo "Validar credenciais nos reports". Os nomes entram na descrição.`,
      );
  }
}

// Monta a descrição publicada do Test: objetivo, reports (quando há vários) e pré-condição.
export function testDescription(test) {
  let objective = String(test.notes || "")
    .trim()
    .replace(/^objetivo:\s*/i, "");
  const cut = objective.search(
    /\n\s*(prioridade|técnica|tecnica|origem|fontes|critérios|criterios)\s*:/i,
  );
  if (cut >= 0) objective = objective.slice(0, cut).trim();
  const lines = [objective || test.title];
  if (test.reports?.length > 1)
    lines.push(`Reports: ${test.reports.join(", ")}.`);
  const precondition = String(test.preconditions || "").trim();
  if (precondition)
    lines.push(
      `Observação: este teste precisa da pré-condição: ${precondition}`,
    );
  return lines.join("\n\n");
}
