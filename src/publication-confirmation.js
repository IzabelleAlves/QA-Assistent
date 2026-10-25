import { publicationReview } from './publication-review.js';
// A confirmação vem da interface do cliente MCP, nunca de um argumento do modelo.
export async function publishWithConfirmation(publication, server, draftId) {
  const record = await publication.read(draftId);
  if (!publication.writesEnabled()) throw new Error('A publicação está desativada nesta instalação. Peça ao responsável pela configuração para habilitá-la e reiniciar a conexão. Seu rascunho permanece salvo.');
  if (record.approval?.hash !== record.hash) {
    if (!server.getClientCapabilities()?.elicitation?.form) {
      throw new Error('Esta sessão não oferece a confirmação de publicação pela interface. Seu rascunho permanece salvo. Use uma sessão com suporte a formulários MCP ou peça ajuda ao responsável pela configuração. Não publique sem confirmação humana.');
    }
    const newCount = record.draft.tests.filter(t => t.destination?.mode === 'create').length;
    const existingCount = record.draft.tests.length - newCount;
    const iterationCount = record.draft.tests.reduce((total, t) => total + (t.dataset?.rows.length ?? 1), 0);
    const answer = await server.elicitInput({
      mode: 'form',
      message: `Publicar ${record.draft.tests.length} testes: criar ${newCount} issues Test e atualizar ${existingCount} existentes, vinculadas à história ${record.draft.storyKey}? Total de iterações planejadas: ${iterationCount}. Confira os passos e dados abaixo.\n\n` + publicationReview(record),
      requestedSchema: { type: 'object', properties: { confirm: { type: 'boolean', title: 'Aprovo os passos e o destino e autorizo publicar', default: false } }, required: ['confirm'] },
    });
    if (answer.action !== 'accept' || answer.content?.confirm !== true) return { id: draftId, published: false, message: 'Publicação cancelada pelo usuário. Nenhuma escrita foi iniciada por esta chamada.' };
    await publication.approve(draftId, record.hash, 'mcp-form');
  }
  return publication.publish(draftId);
}
