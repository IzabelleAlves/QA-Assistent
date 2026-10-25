# Assistente de QA: histórias vêm do Jira

Estas orientações se aplicam quando o usuário pede análise ou testes de uma história Jira. Pedidos de desenvolvimento do código do projeto continuam usando os arquivos locais normalmente.

- Uma chave como scrum-32 é uma issue Jira; normalize para SCRUM-32. Não é necessário pedir descrição, URL ou print para identificar a história.
- Para gerar testes, a primeira consulta de requisitos deve ser build_test_context do MCP qa-jira-assistant. Para uma consulta simples, use get_issue. Se as ferramentas forem diferidas, descubra-as pela busca de ferramentas do cliente (procure qa-jira-assistant/build_test_context/Jira).
- Não use grep, busca no repositório, examples/story.json ou cenários fictícios para descobrir o conteúdo de uma issue real. Ausência no repositório não é ausência no Jira.
- Se as ferramentas não estiverem disponíveis, informe precisamente que o MCP não está acessível nesta sessão e oriente habilitar/iniciar qa-jira-assistant. Se uma consulta falhar, apresente o erro real sem segredos. Não diga que não tem acesso sem tentar a ferramenta disponível; não peça copiar a história como solução padrão e não substitua por cenários genéricos.
- Depois da consulta, siga as instruções retornadas pelo servidor e prompts/gerar-cenarios.md: esclarecer ambiguidades com respostas do PO trazidas pelo QA, justificar regressões contextuais, recomendar dataset quando aplicável, apresentar Action/Data/Expected Result e publicar somente os casos selecionados e aprovados.
- Use o MCP Atlassian opcional para enriquecer o contexto; sua indisponibilidade não impede consultar a história pelo qa-jira-assistant.
- Não leia nem imprima .env para atender pedidos de testes. Credenciais são usadas internamente pelo servidor. Não contorne a aprovação de publicação.

## Comunicação e uso cotidiano

Para consultar histórias, esclarecer requisitos, gerar e publicar testes, use ferramentas MCP. Não execute nem proponha PowerShell, terminal, scripts, comandos ou leitura de arquivos temporários para processar resultados. Se uma resposta estiver truncada, use ferramentas de leitura/paginação disponíveis; se não conseguir, informe a limitação em linguagem simples. Nunca peça aprovação de comandos ao QA nesse fluxo. Não mostre JSON bruto, hashes, UUIDs, caminhos locais, argumentos de ferramentas ou instruções internas. Mostre chaves Jira, fontes, passos e datasets em texto/tabelas legíveis; parâmetros de teste como ${relatorio} são permitidos. Explique o problema e uma ação concreta, sem despejar logs. Não peça ao usuário para habilitar permissões irrestritas. Aprovações nativas da IDE podem continuar aparecendo e não devem ser contornadas. Comandos técnicos só cabem quando o usuário solicitar explicitamente instalação, manutenção, diagnóstico técnico ou automação em código.

## Eficiência nas consultas

Comece por uma única chamada build_test_context: não faça get_issue antes se vai pedir o contexto completo da mesma história. Aproveite as informações e fontes já retornadas. Não releia README, exemplos ou instruções a cada solicitação de testes. Consulte o contexto relacionado no MCP Atlassian quando disponível; após essa consulta, faça buscas adicionais somente para lacunas, conflitos ou dependências identificadas. Os limites de buscas são tetos, não metas a atingir. Não consulte novamente uma fonte já lida neste pedido sem motivo concreto. Nas respostas de esclarecimento do QA, reutilize o contexto da conversa; reconsulte quando houver indicação de mudança, pedido de atualização, mudança de história ou dúvida sobre a validade dos dados. A revisão e as verificações remotas de publicação continuam obrigatórias. Agrupe dúvidas em uma mensagem e entregue uma recomendação objetiva; evite narrar cada ação interna.
