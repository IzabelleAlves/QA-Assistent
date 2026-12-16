import { fileURLToPath } from "node:url";
import { JiraClient, jiraOptionsFromEnv } from "./jira.js";
import { XrayClient } from "./xray.js";
import { PublicationService, digest } from "./publication.js";

// Cria o serviço de publicação com diretório, Jira, Xray e destino lidos do ambiente.
export function publicationFromEnv(env = process.env) {
  return new PublicationService({
    directory: fileURLToPath(
      new URL("../outputs/xray-drafts/", import.meta.url),
    ),
    writesEnabled: () => env.XRAY_WRITE_ENABLED === "true",
    getJira: () => new JiraClient(jiraOptionsFromEnv(env)),
    getXray: () =>
      new XrayClient({
        baseUrl: env.XRAY_BASE_URL || undefined,
        clientId: env.XRAY_CLIENT_ID,
        clientSecret: env.XRAY_CLIENT_SECRET,
      }),
    getTarget: () => {
      if (!/^\d+$/.test(env.XRAY_LINK_TYPE_ID ?? ""))
        throw new Error(
          "Configure XRAY_LINK_TYPE_ID com o ID do vínculo de cobertura do Xray.",
        );
      if (!["outward", "inward"].includes(env.XRAY_TEST_RELATION ?? ""))
        throw new Error(
          "Configure XRAY_TEST_RELATION: outward ou inward, visto a partir do Test.",
        );
      if (!env.XRAY_TEST_RELATION_LABEL)
        throw new Error(
          "Configure XRAY_TEST_RELATION_LABEL com o texto exato da relação do Test para a história.",
        );
      let extraFields;
      try {
        extraFields = JSON.parse(env.XRAY_EXTRA_FIELDS_JSON || "{}");
      } catch {
        throw new Error("XRAY_EXTRA_FIELDS_JSON inválido.");
      }
      if (
        !extraFields ||
        Array.isArray(extraFields) ||
        typeof extraFields !== "object" ||
        (extraFields.labels &&
          (!Array.isArray(extraFields.labels) ||
            extraFields.labels.some((l) => typeof l !== "string")))
      )
        throw new Error("Campos adicionais Xray inválidos.");
      return {
        jiraSite: new URL(env.JIRA_BASE_URL).origin,
        xraySite: env.XRAY_BASE_URL || "https://xray.cloud.getxray.app",
        identity: digest({
          jiraEmail: env.JIRA_EMAIL,
          cloudId: env.JIRA_CLOUD_ID || "",
          xrayClientId: env.XRAY_CLIENT_ID || "",
        }),
        linkTypeId: env.XRAY_LINK_TYPE_ID,
        testRelation: env.XRAY_TEST_RELATION,
        testRelationLabel: env.XRAY_TEST_RELATION_LABEL,
        extraFields,
      };
    },
  });
}
