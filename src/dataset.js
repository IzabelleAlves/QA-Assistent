import { z } from "zod";

const MAX_ITERATIONS = 200;
const parameterName = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,59}$/);

// Valida parâmetros, linhas e parâmetros combinatórios de um dataset do Xray.
export const datasetSchema = z
  .object({
    parameters: z.array(parameterName).max(30).default([]),
    rows: z
      .array(z.array(z.string().max(10000)))
      .max(MAX_ITERATIONS)
      .default([]),
    combinatorial: z
      .array(
        z
          .object({
            name: parameterName,
            values: z
              .array(z.string().min(1).max(10000))
              .min(1)
              .max(MAX_ITERATIONS),
          })
          .strict(),
      )
      .max(30)
      .optional()
      .describe(
        "Parâmetros combinatórios: cada valor é combinado com todas as linhas de rows e com os demais combinatórios. Informe só os valores, sem escrever as combinações. Use apenas quando todas as combinações forem válidas.",
      ),
  })
  .strict()
  .refine((d) => {
    const names = datasetNames(d);
    return (
      names.length > 0 &&
      new Set(names).size === names.length &&
      (d.parameters.length > 0) === (d.rows.length > 0) &&
      d.rows.every((r) => r.length === d.parameters.length)
    );
  }, "Dataset exige parâmetros únicos e uma célula por parâmetro em cada linha.")
  .refine(
    (d) =>
      (d.combinatorial ?? []).every(
        (c) => new Set(c.values).size === c.values.length,
      ),
    "Os valores de um parâmetro combinatório não podem se repetir.",
  )
  .refine(
    (d) =>
      (d.combinatorial ?? []).reduce(
        (total, c) => total * c.values.length,
        d.rows.length || 1,
      ) <= MAX_ITERATIONS,
    `As combinações do dataset passam de ${MAX_ITERATIONS} iterações. Reduza os valores ou separe os casos.`,
  );

// Nomes usados nos passos como ${nome}, com e sem combinação.
export function datasetNames(d) {
  return [...d.parameters, ...(d.combinatorial ?? []).map((c) => c.name)];
}

// Expande as combinações no formato do CSV do Xray: a coluna combinatória leva "*".
function flattenDataset(d) {
  const combinatorial = d.combinatorial ?? [];
  let rows = d.parameters.length || !combinatorial.length ? d.rows : [[]];
  for (const { values } of combinatorial)
    rows = values.flatMap((value) => rows.map((row) => [...row, value]));
  return {
    parameters: [...d.parameters, ...combinatorial.map((c) => `${c.name}*`)],
    rows,
  };
}

// Conta as iterações que o Xray executa, já com as combinações.
export const countIterations = (d) => flattenDataset(d).rows.length;

// Agrupa as linhas expandidas do Xray de volta em valores combinatórios. Se elas
// não formarem todas as combinações, mantém as linhas como vieram.
export function compactDataset(d) {
  const starred = d.parameters.map((p) => p.endsWith("*"));
  if (!d.rows.length || !starred.includes(true)) return d;
  const seeds = new Map();
  for (const row of d.rows) {
    const seed = row.filter((_, i) => !starred[i]);
    seeds.set(JSON.stringify(seed), seed);
  }
  const parameters = d.parameters.filter((_, i) => !starred[i]);
  const compact = {
    parameters,
    rows: parameters.length ? [...seeds.values()] : [],
    combinatorial: d.parameters.flatMap((p, i) =>
      starred[i]
        ? [
            {
              name: p.slice(0, -1),
              values: [...new Set(d.rows.map((row) => row[i]))],
            },
          ]
        : [],
    ),
  };
  const expected = compact.combinatorial.reduce(
    (total, c) => total * c.values.length,
    compact.rows.length || 1,
  );
  return expected === d.rows.length && sameDataset(compact, d) ? compact : d;
}

// Converte o dataset para o CSV que a API do Xray importa.
export const datasetCsv = (d) => {
  const { parameters, rows } = flattenDataset(d);
  return (
    [parameters, ...rows]
      .map((row) => row.map((v) => `"${v.replaceAll('"', '""')}"`).join(","))
      .join("\r\n") + "\r\n"
  );
};

// Converte o CSV exportado pelo Xray de volta para parâmetros e linhas.
export function parseDatasetCsv(csv) {
  csv = csv.replace(/^\uFEFF/, "");
  if (!csv.trim()) return null;
  const rows = [];
  let row = [],
    cell = "",
    quoted = false,
    closed = false;
  const endCell = () => {
    row.push(cell);
    cell = "";
    closed = false;
  };
  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i];
    if (quoted) {
      if (ch === '"' && csv[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
        closed = true;
      } else cell += ch;
    } else if (ch === "," || ch === "\n" || ch === "\r") {
      endCell();
      if (ch !== ",") {
        rows.push(row);
        row = [];
        if (ch === "\r" && csv[i + 1] === "\n") i++;
      }
    } else if (ch === '"' && cell === "" && !closed) quoted = true;
    else {
      if (closed || ch === '"') throw new Error("CSV de dataset inválido.");
      cell += ch;
    }
  }
  if (quoted) throw new Error("CSV de dataset incompleto.");
  if (cell || row.length || closed) {
    endCell();
    rows.push(row);
  }
  const parameters = rows.shift();
  if (
    new Set(parameters).size !== parameters.length ||
    rows.some((r) => r.length !== parameters.length)
  )
    throw new Error("CSV de dataset inconsistente.");
  return { parameters, rows };
}

// Compara dois datasets pelo nome da coluna, sem exigir a mesma ordem de colunas.
// Com parâmetro combinatório, a ordem das linhas também é livre: quem gera é o Xray.
export function sameDataset(a, b) {
  if (!a || !b) return a === b;
  a = flattenDataset(a);
  b = flattenDataset(b);
  if (
    a.parameters.length !== b.parameters.length ||
    a.rows.length !== b.rows.length
  )
    return false;
  const indices = a.parameters.map((p) => b.parameters.indexOf(p));
  if (indices.some((i) => i < 0)) return false;
  const left = a.rows.map((row) => JSON.stringify(row));
  const right = b.rows.map((row) => JSON.stringify(indices.map((i) => row[i])));
  if (a.parameters.some((p) => p.endsWith("*"))) {
    left.sort();
    right.sort();
  }
  return left.every((row, i) => row === right[i]);
}

// Indica se o dataset remoto está vazio e pode receber a importação.
export const emptyDataset = (d, expected) =>
  !d ||
  (!flattenDataset(d).rows.length &&
    d.parameters.every(
      (p) => expected && flattenDataset(expected).parameters.includes(p),
    ));
