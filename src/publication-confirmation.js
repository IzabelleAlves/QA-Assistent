// A confirmação vem da interface do cliente MCP, nunca de um argumento do modelo.
export async function publishWithConfirmation(publication, server, draftId) {
  const record = await publication.read(draftId);
  if (!publication.writesEnabled()) throw new Error('Publicação desativada nesta instalação. Configure XRAY_WRITE_ENABLED=true e reinicie o MCP uma vez.');
  if (record.approval?.hash !== record.hash) {
    if (!server.getClientCapabilities()?.elicitation?.form) {
      throw new Error(`Esta IDE não oferece confirmação MCP por formulário. Revise e aprove uma vez no terminal: node scripts/xray-review.js approve ${draftId}. Depois peça para publicar novamente.`);
    }
    const newCount = record.draft.tests.filter(t => t.destination?.mode === 'create').length;
    const existingCount = record.draft.tests.length - newCount;
    const iterationCount = record.draft.tests.reduce((total, t) => total + (t.dataset?.rows.length ?? 1), 0);
    const review = { story: record.draft.storyKey, project: record.draft.projectKey, tests: record.draft.tests, existing: record.existing, target: record.target };
    const answer = await server.elicitInput({
      mode: 'form',
      message: `Publicar ${record.draft.tests.length} testes: criar ${newCount} issues Test e atualizar ${existingCount} existentes, vinculadas à história ${record.draft.storyKey}? Total de iterações planejadas: ${iterationCount}. Confira Action, Data, Expected Result e todas as linhas do dataset. Em Test existente, os passos atuais serão preservados e os novos acrescentados ao final. Dataset existente diferente não será sobrescrito.\n\n` + JSON.stringify(review, null, 2),
      requestedSchema: { type: 'object', properties: { confirm: { type: 'boolean', title: 'Aprovo os passos e o destino e autorizo publicar', default: false } }, required: ['confirm'] },
    });
    if (answer.action !== 'accept' || answer.content?.confirm !== true) return { id: draftId, published: false, message: 'Publicação cancelada pelo usuário. Nenhuma escrita foi iniciada por esta chamada.' };
    await publication.approve(draftId, record.hash, 'mcp-form');
  }
  return publication.publish(draftId);
}
