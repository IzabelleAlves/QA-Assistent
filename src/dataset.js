import { z } from "zod";

// Valida parâmetros e linhas de um dataset parametrizado do Xray.
export const datasetSchema = z
  .object({
    parameters: z
      .array(z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,59}$/))
      .min(1)
      .max(30),
    rows: z
      .array(z.array(z.string().max(10000)))
      .min(1)
      .max(200),
  })
  .strict()
  .refine(
    (d) =>
      new Set(d.parameters).size === d.parameters.length &&
      d.rows.every((r) => r.length === d.parameters.length),
    "Dataset exige parâmetros únicos e uma célula por parâmetro em cada linha.",
  );

// Converte o dataset para o CSV que a API do Xray importa.
export const datasetCsv = (d) =>
  [d.parameters, ...d.rows]
    .map((row) => row.map((v) => `"${v.replaceAll('"', '""')}"`).join(","))
    .join("\r\n") + "\r\n";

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

// Compara dois datasets pelo nome da coluna, sem exigir a mesma ordem.
export function sameDataset(a, b) {
  if (!a || !b) return a === b;
  if (
    a.parameters.length !== b.parameters.length ||
    a.rows.length !== b.rows.length
  )
    return false;
  const indices = a.parameters.map((p) => b.parameters.indexOf(p));
  return (
    indices.every((i) => i >= 0) &&
    a.rows.every((row, r) => row.every((v, c) => v === b.rows[r][indices[c]]))
  );
}

// Indica se o dataset remoto está vazio e pode receber a importação.
export const emptyDataset = (d, expected) =>
  !d ||
  (!d.rows.length &&
    d.parameters.every((p) => expected?.parameters.includes(p)));
