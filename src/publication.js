import { z } from "zod";
import { createHash, randomUUID } from "node:crypto";
import {
  mkdir,
  readFile,
  writeFile,
  rename,
  open,
  unlink,
} from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { datasetSchema, sameDataset, emptyDataset } from "./dataset.js";
import { adfToText, assertStoryIssue } from "./jira.js";

const key = z.string().regex(/^[A-Z][A-Z0-9_]*-\d+$/);
const text = z.string().trim().min(1).max(10000);
const actionText = text.refine(
  (value) => /^O usuário\s+\S/u.test(value),
  'Cada Action deve começar com "O usuário".',
);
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
        return (
          refs.every((p) => t.dataset?.parameters.includes(p)) &&
          (!t.dataset || t.dataset.parameters.every((p) => refs.includes(p)))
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

const canonical = (value) =>
  JSON.stringify(value, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  );
export const digest = (value) =>
  createHash("sha256").update(canonical(value)).digest("hex");
const stepsOf = (remote) =>
  (remote.steps ?? []).map((s) => ({
    action: s.action ?? "",
    data: s.data ?? "",
    result: s.result ?? "",
  }));
const plannedSteps = (t) =>
  t.steps.map((s) => ({
    action: s.action,
    data: s.data,
    result: s.expectedResult,
  }));

// A issue Test recebe o objetivo. Se houver pré-condição, a descrição informa qual é.
export function testDescription(test) {
  let objective = String(test.notes || "")
    .trim()
    .replace(/^objetivo:\s*/i, "");
  const cut = objective.search(
    /\n\s*(prioridade|técnica|tecnica|origem|fontes|critérios|criterios)\s*:/i,
  );
  if (cut >= 0) objective = objective.slice(0, cut).trim();
  const lines = [objective || test.title];
  const precondition = String(test.preconditions || "").trim();
  if (precondition)
    lines.push(
      `Observação: este teste precisa da pré-condição: ${precondition}`,
    );
  return lines.join("\n\n");
}
const recordHash = (r) =>
  digest({ draft: r.draft, target: r.target, existing: r.existing ?? {} });

export class PublicationService {
  constructor({ directory, getJira, getXray, getTarget, writesEnabled }) {
    Object.assign(this, {
      directory,
      getJira,
      getXray,
      getTarget,
      writesEnabled,
    });
  }
  path(id, suffix = ".json") {
    if (!/^[a-f0-9-]{36}$/.test(id))
      throw new Error("ID de rascunho inválido.");
    return join(this.directory, id + suffix);
  }
  async save(record) {
    const file = this.path(record.id);
    const temp = file + "." + randomUUID() + ".tmp";
    await writeFile(temp, JSON.stringify(record, null, 2), { flag: "wx" });
    // Windows/OneDrive pode manter o arquivo aberto brevemente. Repetir só a
    // persistência local, nunca a chamada remota de criação.
    for (let attempt = 0; ; attempt++) {
      try {
        await rename(temp, file);
        break;
      } catch (error) {
        if (!["EPERM", "EACCES", "EBUSY"].includes(error.code) || attempt >= 5)
          throw error;
        await delay(40 * (attempt + 1));
      }
    }
  }
  async read(id) {
    const record = JSON.parse(await readFile(this.path(id), "utf8"));
    draftSchema.parse(record.draft);
    if (record.id !== id || recordHash(record) !== record.hash)
      throw new Error(
        "Rascunho alterado ou de versão antiga. Prepare e aprove uma nova versão.",
      );
    return record;
  }
  async locked(id, action) {
    await mkdir(this.directory, { recursive: true });
    const file = this.path(id, ".lock");
    let lock;
    try {
      lock = await open(file, "wx");
    } catch {
      throw new Error(
        "Operação em andamento ou lock de execução interrompida. Verifique antes de tentar novamente.",
      );
    }
    try {
      return await action();
    } finally {
      await lock.close();
      await unlink(file);
    }
  }
  async prepare(input, approvedTestIds) {
    const draft = draftSchema.parse(
      approvedTestIds ? { ...input, approvedTestIds } : input,
    );
    const target = this.getTarget();
    const jira = this.getJira();
    assertStoryIssue(await jira.getIssue(draft.storyKey));
    const existing = {};
    for (const t of draft.tests.filter(
      (t) => t.destination.mode !== "create",
    )) {
      const issue = await jira.request(
        `issue/${t.destination.issueKey}?fields=summary,project,issuelinks`,
      );
      if (
        t.destination.mode !== "reuse" &&
        issue.fields?.project?.key !== draft.projectKey
      )
        throw new Error(
          "O Test existente deve pertencer ao projeto de destino informado.",
        );
      const remote = await this.getXray().getTest(issue.id);
      if (remote.testType?.name !== "Manual")
        throw new Error(
          "A issue de destino deve ser um Test Manual do Xray; não será convertida automaticamente.",
        );
      existing[t.id] = {
        issueKey: t.destination.issueKey,
        issueId: issue.id,
        title: issue.fields.summary,
        steps: stepsOf(remote),
        policy: "append",
        notice:
          "Preservar passos atuais e adicionar os passos aprovados ao final. Resumo, descrição e demais metadados existentes não serão alterados.",
      };
      if (t.destination.mode === "reuse") {
        t.title = issue.fields.summary;
        existing[t.id].originStories = await this.originStories(issue, target);
        existing[t.id].policy = "link-only";
        existing[t.id].notice =
          "Reaproveitar apenas pelo vínculo; preservar passos, dataset e metadados.";
        existing[t.id].dataset = await this.getXray().getDataset(
          t.destination.issueKey,
        );
      }
      if (t.dataset) {
        const current = await this.getXray().getDataset(t.destination.issueKey);
        if (
          !emptyDataset(current, t.dataset) &&
          !sameDataset(current, t.dataset)
        )
          throw new Error(
            "O Test já tem outro dataset. Não será sobrescrito: escolha um novo Test ou revise o destino.",
          );
        existing[t.id].dataset = current;
      }
    }
    const record = {
      id: randomUUID(),
      draft,
      target,
      existing,
      createdAt: new Date().toISOString(),
      approval: null,
      results: draft.tests.map((t) => ({ id: t.id, state: "pending" })),
    };
    record.hash = recordHash(record);
    await mkdir(this.directory, { recursive: true });
    await this.save(record);
    return record;
  }
  async originStories(issue, target = this.getTarget()) {
    const side =
      target.testRelation === "outward" ? "outwardIssue" : "inwardIssue";
    const keys = [
      ...new Set(
        (issue.fields.issuelinks ?? [])
          .filter((link) => link.type?.id === target.linkTypeId)
          .map((link) => link[side]?.key)
          .filter(Boolean),
      ),
    ];
    const stories = [];
    for (const key of keys) {
      const linked = await this.getJira().getIssue(key);
      if (["story", "história"].includes(String(linked.type).toLowerCase())) {
        stories.push({
          key,
          title: linked.summary ?? "",
          url: target.jiraSite + "/browse/" + key,
        });
      }
    }
    return stories;
  }
  async inspectTest(issueKey) {
    key.parse(issueKey);
    const issue = await this.getJira().request(
      `issue/${issueKey}?fields=summary,project,description,issuelinks`,
    );
    const remote = await this.getXray().getTest(issue.id);
    if (remote.testType?.name !== "Manual")
      throw new Error("A issue deve ser um Test Manual do Xray.");
    return {
      issueKey,
      url: this.getTarget().jiraSite + "/browse/" + issueKey,
      originStories: await this.originStories(issue),
      title: issue.fields.summary,
      description: adfToText(issue.fields.description),
      steps: stepsOf(remote),
      dataset: await this.getXray().getDataset(issueKey),
      links: issue.fields.issuelinks ?? [],
    };
  }
  // CLI interativa ou resposta humana a formulário MCP; sem ferramenta de autoaprovação.
  async approve(id, expectedHash, method = "local-interactive-cli") {
    if (!["local-interactive-cli", "mcp-form"].includes(method))
      throw new Error("Método de aprovação inválido.");
    return this.locked(id, async () => {
      const r = await this.read(id);
      if (
        r.hash !== expectedHash ||
        digest(r.target) !== digest(this.getTarget())
      )
        throw new Error("Versão ou destino mudou. Revise novamente.");
      if (r.results.some((t) => t.state !== "pending"))
        throw new Error("Publicação já iniciada; aprovação preservada.");
      r.approval = {
        hash: r.hash,
        approvedAt: new Date().toISOString(),
        method,
      };
      await this.save(r);
      return { id, approved: true, hash: r.hash };
    });
  }
  async reconcile(id, testId, issueKey) {
    key.parse(issueKey);
    return this.locked(id, async () => {
      const r = await this.read(id);
      if (
        digest(r.target) !== digest(this.getTarget()) ||
        r.approval?.hash !== r.hash
      )
        throw new Error("Destino ou aprovação inválidos.");
      const index = r.results.findIndex((t) => t.id === testId);
      const item = r.results[index];
      if (item && ["updating", "update_uncertain"].includes(item.state)) {
        const before = r.existing[item.id];
        if (issueKey !== before.issueKey)
          throw new Error("A chave deve ser a issue existente aprovada.");
        const remote = await this.getXray().getTest(before.issueId);
        if (
          remote.testType?.name !== "Manual" ||
          digest(stepsOf(remote)) !==
            digest([...before.steps, ...plannedSteps(r.draft.tests[index])])
        )
          throw new Error(
            "Atualização incompleta ou divergente. Confira os passos no Xray; não repetir adições automaticamente.",
          );
        Object.assign(item, {
          key: issueKey,
          issueId: before.issueId,
          state: "created",
          url: `${r.target.jiraSite}/browse/${issueKey}`,
          operation: "updated",
          reconciledAt: new Date().toISOString(),
        });
        delete item.error;
        await this.save(r);
        return r;
      }
      if (!item || !["uncertain", "creating"].includes(item.state))
        throw new Error("O teste não tem criação pendente de reconciliação.");
      const issue = await this.getJira().request(
        `issue/${issueKey}?fields=labels,summary,project,description`,
      );
      const expected = r.draft.tests[index];
      const description = adfToText(issue.fields?.description);
      if (
        !issue.fields?.labels?.includes("AI") ||
        description.trim() !== testDescription(expected) ||
        issue.fields.summary !== expected.title ||
        issue.fields.project?.key !== r.draft.projectKey
      )
        throw new Error(
          "Issue não corresponde à label AI, à descrição, ao título e ao projeto aprovados.",
        );
      const remote = await this.getXray().getTest(issue.id);
      const steps = remote.steps?.map((s) => ({
        action: s.action,
        data: s.data ?? "",
        result: s.result,
      }));
      if (
        remote.testType?.name !== "Manual" ||
        digest(steps) !==
          digest(
            expected.steps.map((s) => ({
              action: s.action,
              data: s.data,
              result: s.expectedResult,
            })),
          )
      )
        throw new Error("Passos remotos não correspondem à versão aprovada.");
      Object.assign(item, {
        key: issueKey,
        issueId: issue.id,
        state: "created",
        url: `${r.target.jiraSite}/browse/${issueKey}`,
        reconciledAt: new Date().toISOString(),
      });
      delete item.error;
      await this.save(r);
      return r;
    });
  }
  async publish(id) {
    return this.locked(id, async () => {
      const r = await this.read(id);
      if (!this.writesEnabled())
        throw new Error(
          "Publicação desativada. Configure XRAY_WRITE_ENABLED=true após revisar a configuração.",
        );
      if (r.approval?.hash !== r.hash)
        throw new Error(
          "A versão precisa de aprovação humana antes da publicação.",
        );
      if (digest(r.target) !== digest(this.getTarget()))
        throw new Error(
          "Destino/configuração mudou. Prepare uma nova versão e aprove novamente.",
        );
      if (
        r.results.some((t) =>
          ["creating", "uncertain", "updating", "update_uncertain"].includes(
            t.state,
          ),
        )
      )
        throw new Error(
          "Operação anterior com resultado incerto. Consulte o Jira/Xray e reconcilie manualmente; não publique outro rascunho para repetir estes testes.",
        );
      const jira = this.getJira();
      assertStoryIssue(await jira.getIssue(r.draft.storyKey));
      const types = await jira.request("issueLinkType");
      const link = types.issueLinkTypes?.find(
        (t) => t.id === r.target.linkTypeId,
      );
      if (!link || link[r.target.testRelation] !== r.target.testRelationLabel)
        throw new Error(
          "Tipo/direção de vínculo não confere com a configuração aprovada.",
        );
      const xray = this.getXray();
      await xray.authenticate();
      for (let i = 0; i < r.draft.tests.length; i++) {
        const item = r.results[i];
        const t = r.draft.tests[i];
        if (item.state === "linked") continue;
        if (t.destination.mode === "reuse") {
          const before = r.existing[t.id];
          const current = await xray.getTest(before.issueId);
          if (
            current.testType?.name !== "Manual" ||
            digest(stepsOf(current)) !== digest(before.steps) ||
            !sameDataset(await xray.getDataset(before.issueKey), before.dataset)
          ) {
            throw new Error(
              "O Test a reaproveitar mudou desde a revisão. Prepare uma nova versão antes de vincular.",
            );
          }
          Object.assign(item, {
            state: "created",
            key: before.issueKey,
            issueId: before.issueId,
            operation: "reused",
            originStories: before.originStories ?? [],
            storyKey: r.draft.storyKey,
            url: `${r.target.jiraSite}/browse/${before.issueKey}`,
          });
          await this.save(r);
        }
        if (item.state === "pending" && t.destination.mode === "existing") {
          const before = r.existing[t.id];
          // Serializa escrita no mesmo Test, mesmo entre rascunhos diferentes.
          const hex = digest({
            site: r.target.jiraSite,
            issueKey: before.issueKey,
          });
          const resourceLock = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
          const updated = await this.locked(resourceLock, async () => {
            const current = await xray.getTest(before.issueId);
            if (
              current.testType?.name !== "Manual" ||
              digest(stepsOf(current)) !== digest(before.steps)
            )
              throw new Error(
                "Os passos existentes mudaram desde a revisão. Prepare uma nova versão antes de publicar.",
              );
            if (
              t.dataset &&
              !sameDataset(
                await xray.getDataset(before.issueKey),
                before.dataset,
              )
            )
              throw new Error(
                "Dataset existente mudou desde a revisão. Nenhum passo será adicionado.",
              );
            Object.assign(item, {
              state: "updating",
              key: before.issueKey,
              issueId: before.issueId,
              operation: "updated",
              url: `${r.target.jiraSite}/browse/${before.issueKey}`,
            });
            await this.save(r);
            const expected = [...before.steps];
            try {
              for (const step of plannedSteps(t)) {
                const check = await xray.getTest(before.issueId);
                if (digest(stepsOf(check)) !== digest(expected))
                  throw new Error("Passos alterados durante a publicação.");
                await xray.addTestStep(before.issueId, step);
                expected.push(step);
              }
              if (
                digest(stepsOf(await xray.getTest(before.issueId))) !==
                digest(expected)
              )
                throw new Error("Passos finais não confirmados.");
              item.state = "created";
              await this.save(r);
              return true;
            } catch {
              item.state = "update_uncertain";
              item.error =
                "Adição de passos não confirmada. Os passos anteriores foram preservados. Conferir no Xray antes de reconciliar; não repetir automaticamente.";
              await this.save(r);
              return false;
            }
          });
          if (!updated) return r;
        }
        if (item.state === "pending") {
          item.state = "creating";
          item.marker = `qa-draft-${r.id}-${i}`;
          await this.save(r); // Persistir intenção ANTES do efeito externo.
          try {
            const created = await xray.createTest(
              {
                ...r.target.extraFields,
                project: { key: r.draft.projectKey },
                summary: t.title,
                description: testDescription(t),
                labels: ["AI"],
              },
              t.steps.map((s) => ({
                action: s.action,
                data: s.data,
                result: s.expectedResult,
              })),
            );
            Object.assign(item, created, {
              state: "created",
              url: `${r.target.jiraSite}/browse/${created.key}`,
            });
            await this.save(r);
          } catch {
            item.state = "uncertain";
            item.error =
              "Resultado de criação incerto. Pesquise o marcador no Jira antes de qualquer nova criação.";
            await this.save(r);
            return r;
          }
        }
        if (t.dataset) {
          // Consulta primeiro: recupera timeout após sucesso sem reenviar linhas.
          const hex = digest({ site: r.target.jiraSite, issueKey: item.key });
          const resourceLock = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
          const datasetReady = await this.locked(resourceLock, async () => {
            try {
              const current = await xray.getDataset(item.key);
              if (!sameDataset(current, t.dataset)) {
                if (
                  item.datasetState === "importing" ||
                  item.datasetState === "uncertain"
                )
                  throw new Error("Importação anterior incerta; não repetir.");
                if (!emptyDataset(current, t.dataset))
                  throw new Error(
                    "Dataset remoto divergente; não sobrescrever.",
                  );
                item.datasetState = "importing";
                await this.save(r);
                await xray.importDataset(item.key, t.dataset);
                if (!sameDataset(await xray.getDataset(item.key), t.dataset))
                  throw new Error("Dataset importado não confirmado.");
              }
              item.datasetState = "confirmed";
              item.iterations = t.dataset.rows.length;
              delete item.error;
              await this.save(r);
              return true;
            } catch {
              item.datasetState = "uncertain";
              item.error =
                "Test existe, mas dataset não confirmado. Retome o mesmo rascunho: somente a leitura de valores idênticos libera a continuação; não há reimportação automática.";
              await this.save(r);
              return false;
            }
          });
          if (!datasetReady) return r;
        }
        try {
          const existing = await jira.request(
            `issue/${item.key}?fields=issuelinks`,
          );
          const side =
            r.target.testRelation === "outward"
              ? "outwardIssue"
              : "inwardIssue";
          const linked = (issue) =>
            issue.fields?.issuelinks?.some(
              (l) =>
                l.type?.id === r.target.linkTypeId &&
                l[side]?.key === r.draft.storyKey,
            );
          if (!linked(existing)) {
            // Do ponto de vista do Test, o destino outwardIssue recebe a relação outward.
            const body =
              r.target.testRelation === "outward"
                ? {
                    inwardIssue: { key: item.key },
                    outwardIssue: { key: r.draft.storyKey },
                  }
                : {
                    outwardIssue: { key: item.key },
                    inwardIssue: { key: r.draft.storyKey },
                  };
            await jira.request("issueLink", {
              type: { id: r.target.linkTypeId },
              ...body,
            });
          }
          if (
            !linked(await jira.request(`issue/${item.key}?fields=issuelinks`))
          )
            throw new Error("Vínculo não confirmado.");
          item.state = "linked";
          delete item.error;
        } catch {
          item.state = "created";
          item.error =
            "Test disponível, vínculo não confirmado. Repetir publicação verifica o vínculo sem recriar o teste.";
        }
        await this.save(r);
        if (item.state !== "linked") break;
      }
      return r;
    });
  }
}
