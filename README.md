# Assistente de QA integrado ao Jira — TCC

Projeto de Sistemas para Internet. Início: 19/10/2026. Meta proposta de entrega: 13/12/2026.

Objetivo: permitir que o QA peça cenários de teste por uma chave de história no chat de um agente, com recuperação automática de requisitos e bugs do Jira e revisão humana dos resultados.

## Estado real desta versão

Implementado: cliente de leitura do Jira Cloud, busca JQL paginada, conversão textual básica de ADF, CLI, servidor MCP via stdio, contexto inicial por vínculos/rótulos e instruções de geração para o agente. Dependências MCP e Zod fixadas no package-lock.json.

A conexão com um Jira real e o fluxo de geração/revisão no Cursor ainda precisam ser validados. Não há geração de IA independente do agente da IDE nem automação Playwright implementada. A demo apenas normaliza uma história fictícia.

## Executar

Requisito: Node.js 22 ou superior. Ambiente inicial verificado: Node.js 25.1.0. Os comandos abaixo podem ser executados no terminal da pasta do projeto; no Windows, use `npm.cmd` se a política do PowerShell bloquear `npm.ps1`.

```powershell
npm.cmd ci --ignore-scripts
npm.cmd test
npm.cmd run demo
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Preencha `.env` localmente com o endereço do seu Jira, email e token de API. Nunca coloque o token no chat ou no Git. O arquivo `.env` está ignorado pelo Git. Para o protótipo pessoal, há autenticação básica com email/token; uma versão distribuída deverá avaliar OAuth 2.0.

```powershell
npm.cmd run jira -- issue QA-123
npm.cmd run jira -- search 'project = QA ORDER BY updated DESC'
```

Troque QA-123 e QA por valores do seu Jira. Neste projeto os critérios ficam na descrição: mantenha `JIRA_ACCEPTANCE_FIELD` vazio. O agente interpreta a descrição usando as instruções de geração; a CLI apenas apresenta o texto. Campo separado continua disponível como configuração opcional para outros projetos.

Para tokens com escopos que utilizem o gateway Atlassian, configure também `JIRA_CLOUD_ID`. O tipo de token, seus escopos e o campo de critérios devem ser confirmados na integração real.

A busca retorna até cinco páginas de 50 itens solicitados por padrão e sinaliza truncamento. Esse limite protege a execução inicial; não significa que todas as issues foram consultadas. Não há cache persistente nem escrita no Jira. Comentários e anexos ainda não são recuperados. Erros de HTTP 429 são reportados sem repetição automática nesta versão.

## Documentação

- [Configurar e usar no VS Code](docs/07-vscode.md)

- [Configurar e usar no Cursor](docs/06-cursor.md)

- [Proposta e escopo](docs/01-proposta.md)
- [Arquitetura e requisitos](docs/02-arquitetura.md)
- [Avaliação](docs/03-avaliacao.md)
- [Cronograma e próximos passos](docs/04-plano.md)
- [Fontes e leituras](docs/05-fontes.md)
- [Exemplo de saída esperada](examples/cenarios-esperados.md)

Nome do projeto e escolhas de implementação são provisórios. A documentação descreve explicitamente o que já funciona e o que é planejado.
