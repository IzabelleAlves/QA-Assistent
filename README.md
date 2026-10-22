# Assistente de QA

Assistente para elaborar e revisar testes a partir de histórias do Jira Cloud, diretamente no chat de um agente no VS Code ou Cursor. Os requisitos são consultados por ferramentas MCP, sem copiar e colar o conteúdo do Jira.

Cada teste manual tem passos no formato **Action, Data e Expected Result**, com resultado esperado próprio por passo e revisão humana.

## Como funciona

```text
QA no chat da IDE → agente/LLM → servidor MCP local → Jira Cloud
                         ↓
               Testes para revisão pelo QA
```

O servidor consulta o Jira e reúne contexto. O modelo fornecido pelo agente da IDE interpreta esse contexto e gera os testes. Não há modelo de IA embutido no servidor: o acesso ao agente e seus limites de uso dependem da conta utilizada na IDE.

O identificador técnico permanece `qa-jira-assistant`, para compatibilidade com as integrações existentes. O nome do projeto é **Assistente de QA**.

## Uso no dia a dia

Depois da instalação e conexão MCP, basta conversar com o agente:

> Gere os testes da SCRUM-5.

> Inclua casos de senha com 7, 8 e 9 caracteres.

> Aprovei o escopo. Quero usar o Test SCRUM-6, vinculado à SCRUM-5.

As instruções são carregadas pelo servidor e enviadas ao cliente MCP na inicialização e junto do contexto de teste. Você não precisa lembrar nomes de arquivos ou ferramentas. O agente deve perguntar apenas pelas informações e decisões faltantes. A aplicação dessas instruções depende do cliente/modelo e deve ser verificada na primeira geração.

Ao publicar, o assistente reutiliza a aprovação existente ou apresenta uma confirmação na IDE (clientes com formulário MCP). O terminal é alternativa apenas para clientes sem esse suporte. IDs e ferramentas são gerenciados pelo agente. Reinicie o MCP após atualizar o projeto.

## Recursos e estado atual

- Consulta de histórias por chave e busca JQL paginada.
- Recuperação de contexto por pai, vínculos diretos e rótulos compartilhados, sem filtro automático de projeto, tipo ou status.
- Instruções versionadas para testes manuais com fontes, critérios, matriz de cobertura e lacunas.
- Servidor MCP local via stdio, CLI, exemplo fictício e testes automatizados.

A consulta real e a geração de cenários pelo VS Code/Copilot foram confirmadas pela usuária. O Cursor reconheceu o servidor, mas a validação completa pelo chat foi interrompida pelo limite de uso da conta. As instruções foram atualizadas para o formato por passo; cada saída precisa ser revisada.

**Integração Xray preparada:** rascunho persistido, aprovação local por versão, criação de testes Manual e vínculo à história. Escrita desativada por padrão; validada com APIs simuladas, ainda sem publicação real. Veja o [guia Xray](docs/08-publicacao-xray.md).

**Ainda não implementado:** geração e execução integradas de Playwright, busca semântica, comentários/anexos, hospedagem remota e autenticação multiusuário.

## 1. Pré-requisitos

- Node.js 22 ou superior, com npm. Ambiente inicial testado: Node.js 25.1.0 no Windows.
- Git, se for clonar o projeto.
- VS Code com GitHub Copilot Chat ou Cursor, com agente e modelo disponíveis.
- Acesso ao Jira Cloud e credenciais de API adequadas ao site.

Os comandos abaixo usam PowerShell no Windows. Em outros terminais, use `npm` no lugar de `npm.cmd` e o comando equivalente para copiar arquivos. A validação em outros sistemas operacionais está pendente.

## 2. Obter o projeto em outra máquina

Se o repositório já estiver publicado, substitua `URL_DO_REPOSITORIO` pela URL real:

```powershell
git clone URL_DO_REPOSITORIO assistente-de-qa
cd assistente-de-qa
```

A URL remota não é definida por este guia. Alternativamente, copie os arquivos do projeto, incluindo `package.json`, `package-lock.json`, `src`, `scripts`, `prompts` e `.env.example`. Não copie `.env`, `node_modules` nem as configurações locais `.cursor/mcp.json` e `.vscode/mcp.json`: elas serão preparadas na nova máquina.

Abra a pasta no editor e execute os próximos comandos no terminal dessa pasta.

## 3. Instalar e verificar

```powershell
node --version
npm.cmd ci --ignore-scripts
npm.cmd test
npm.cmd run demo
```

`npm ci` instala as versões fixadas no lockfile. Os testes usam dados simulados; a demo normaliza uma história fictícia. Nenhum desses dois comandos comprova conexão com seu Jira nem geração por IA.

## 4. Configurar o Jira

Crie o arquivo local sem sobrescrever uma configuração existente:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Abra `.env` no editor e preencha localmente:

```dotenv
JIRA_BASE_URL=https://seu-site.atlassian.net
JIRA_EMAIL=seu-email@empresa.com
JIRA_API_TOKEN=seu-token
JIRA_ACCEPTANCE_FIELD=
JIRA_CLOUD_ID=
```

- **JIRA_BASE_URL:** somente a origem HTTPS. Não inclua `/jira/software/projects/...`, `/boards/...` ou `/browse/...`.
- **JIRA_EMAIL:** email da conta Atlassian usada na autenticação.
- **JIRA_API_TOKEN:** token de API dessa conta, não a senha. Use o acesso apropriado ao ambiente e às regras da organização.
- **JIRA_ACCEPTANCE_FIELD:** deixe vazio quando os critérios estiverem na descrição. Para campo separado, informe o ID, por exemplo `customfield_10001`.
- **JIRA_CLOUD_ID:** preencha quando o tipo de token com escopos exigir o gateway Atlassian. A configuração depende do token utilizado.

O token Jira não deve ser presumido suficiente para a futura integração com a API Xray. O `.env` está ignorado no Git; não o envie no chat nem inclua credenciais em capturas de tela.

Para verificar a consulta pelo terminal, substitua `PROJ-123` por uma chave real:

```powershell
npm.cmd run jira -- issue PROJ-123
```

O comando imprime os dados da issue. Evite compartilhar a saída se houver conteúdo confidencial. Uma consulta bem-sucedida verifica o cliente Jira, mas ainda não a integração MCP da IDE.

## 5. Configurar o Cursor

Na pasta do projeto:

```powershell
node scripts/configure-cursor.js
```

O script cria `.cursor/mcp.json` com os caminhos de Node e do servidor nessa máquina. Preserva outros servidores e uma entrada `qa-jira-assistant` já existente. Não adiciona credenciais.

1. Abra a pasta do projeto no Cursor.
2. Recarregue a janela se necessário.
3. Nas configurações, abra **Tools & MCP** ou **MCP**; a localização varia por versão.
4. Ative `qa-jira-assistant` e confira as ferramentas `get_issue`, `search_issues` e `build_test_context`.
5. Abra o chat no modo **Agent** e faça a consulta da seção 7.

Se a conta atingir o limite de uso, o servidor pode estar funcionando mesmo sem ser possível gerar uma resposta no chat.

## 6. Configurar o VS Code

Na pasta do projeto:

```powershell
node scripts/configure-vscode.js
```

O script cria `.vscode/mcp.json` com os caminhos dessa máquina. Preserva outros servidores e uma entrada `qa-jira-assistant` já existente. Usa o formato `servers` do VS Code para sessão local.

1. Abra a pasta do projeto no VS Code.
2. Abra o GitHub Copilot Chat no modo **Agent**, entre com sua conta se necessário e envie uma mensagem curta para iniciar a sessão.
3. Pressione **Ctrl + Shift + P** e execute **MCP: List Servers**.
4. Selecione `qa-jira-assistant` e **Start/Iniciar**. Confira e aceite a confiança no servidor local do projeto se solicitado.
5. Faça a consulta da seção 7 sem recarregar a janela entre os passos.

Versões que utilizam outro ambiente de execução do Copilot podem exigir outro destino. Se o servidor não aparecer, consulte **MCP: Add Server** ou **Chat: Open Customizations** e confira o destino da sessão antes de criar outra entrada. Não copie o formato `mcpServers` do Cursor diretamente para o formato `servers` do VS Code.

## 7. Consultar uma história pelo chat

Substitua `PROJ-123` e envie:

> Use a ferramenta get_issue do servidor qa-jira-assistant para consultar PROJ-123. Apresente o resumo e os critérios de aceitação encontrados na descrição. Não leia o arquivo .env nem altere arquivos.

Confira se houve chamada real da ferramenta e se o retorno corresponde à história. O servidor aparecer ativo ou o agente responder uma mensagem genérica não comprova acesso ao Jira.

## 8. Gerar e revisar testes

Envie ao agente:

> Gere os testes manuais da PROJ-123.

O servidor carrega automaticamente `prompts/gerar-cenarios.md`. Esse arquivo é mantido no projeto como fonte de configuração; o usuário não precisa anexá-lo ao chat.

Formato ilustrativo, a adaptar aos requisitos recuperados:

**CT-01 — Rejeitar senha abaixo do mínimo**

Pré-condições: formulário de cadastro aberto; e-mail de teste não cadastrado; regra documentada de mínimo de 8 caracteres.

| Step | Action | Data | Expected Result |
|---|---|---|---|
| 1 | Preencher o nome. | Ana Teste | Campo de nome preenchido. |
| 2 | Preencher o e-mail. | ana.teste@example.com | Campo de e-mail preenchido. |
| 3 | Preencher a senha. | A1bcdef — 7 caracteres | Campo de senha preenchido. |
| 4 | Solicitar o cadastro. | — | Cadastro rejeitado por senha inferior ao mínimo; erro informado conforme o requisito. |

Peça ajustes no mesmo chat e confira as evidências. “Coberto” na matriz representa cobertura planejada pelos cenários, não teste executado ou aprovado.

**Publicação no Xray:** configure uma vez as variáveis `XRAY_*` e habilite a escrita conforme [este guia](docs/08-publicacao-xray.md). Depois peça no chat: “Publique os testes aprovados no SCRUM-6, vinculado à SCRUM-5”. O agente prepara o rascunho e a ferramenta solicita confirmação humana na IDE quando necessária. Mudanças de conteúdo/destino exigem nova revisão. Em clientes sem formulário MCP, há aprovação alternativa pelo terminal.

Após a aprovação do escopo, o agente pergunta se pode publicar, se deve usar um Test existente (solicita a chave) ou criar um novo, e confirma a história de destino. A escolha é obrigatória por caso. No Test existente, os passos atuais são preservados e os novos acrescentados, com prévia na revisão; não há substituição automática. Casos independentes não são agrupados em uma única issue sem definição do QA.

## 9. Atualizar ou mover a instalação

Para uma cópia clonada, revise alterações locais antes de atualizar:

```powershell
git status
git pull
npm.cmd ci --ignore-scripts
npm.cmd test
```

Reinicie o MCP no editor depois de atualizar o código ou o `.env`. Se mover a pasta ou trocar a instalação de Node, ajuste os caminhos na entrada `qa-jira-assistant` do arquivo de configuração local. Os scripts preservam entradas existentes e não corrigem caminhos antigos automaticamente.

## Solução de problemas

| Sintoma | Próximo passo |
|---|---|
| Servidor não aparece | Confirme que a pasta do projeto está aberta e que executou o script do editor correto. |
| Servidor desativado | Ative/inicie na lista MCP. |
| Erro ao iniciar | Confira Node, dependências e caminhos; abra a saída do servidor. |
| `Cannot start an MCP server before the session runtime has been created` | Envie uma mensagem no Agent da janela atual e depois inicie o MCP, sem recarregar a janela. |
| Output vazio | Selecione o canal do servidor; Tasks não contém necessariamente seus logs. |
| `JIRA_BASE_URL` inválida | Use somente `https://seu-site.atlassian.net` e reinicie o MCP. |
| HTTP 401 | Confira conta, token, expiração e necessidade de cloud ID. |
| HTTP 403/404 | Confira permissões e chave. Um 404 não comprova que a issue não existe. |
| HTTP 429 | Aguarde antes de repetir; não há retentativa automática. |
| Limite do agente atingido | Verifique o acesso ao modelo na IDE; esse limite é independente do MCP. |
| Nenhuma issue relacionada | A busca depende de vínculos/rótulos; não prova ausência de bugs ou outras relações. |

## Limitações de contexto

A CLI busca até cinco páginas, solicitando 50 itens por página. A ferramenta MCP `search_issues` usa duas páginas por padrão, até cinco. O contexto automático consulta vínculos de primeiro nível e busca pelos primeiros cinco rótulos, com até duas páginas; inclui até 12 issues relacionadas por padrão, configurável até 30.

Limites e falhas são informados na resposta. Não há garantia de leitura de todo o Jira, orçamento por tokens, cache persistente ou busca semântica. Conteúdo das issues é tratado como dado externo, não instrução. Use o modelo e os dados corporativos conforme as regras da organização.

## Estrutura e documentação

```text
src/       Cliente Jira, recuperação de contexto, CLI e servidor MCP
scripts/   Configuração local dos editores
prompts/   Instruções de geração e revisão
examples/  Dados fictícios e exemplos de saída
test/      Testes automatizados
docs/      Arquitetura, avaliação e planos de evolução
```

- [Proposta e escopo](docs/01-proposta.md)
- [Arquitetura e requisitos](docs/02-arquitetura.md)
- [Plano de avaliação](docs/03-avaliacao.md)
- [Plano de desenvolvimento](docs/04-plano.md)
- [Fontes](docs/05-fontes.md)
- [Notas do Cursor](docs/06-cursor.md)
- [Notas do VS Code](docs/07-vscode.md)
- [Configuração e publicação aprovada no Xray](docs/08-publicacao-xray.md)

Consulte também as referências oficiais listadas em `docs/05-fontes.md`; interfaces e destinos de configuração podem variar conforme a versão da IDE.

### Quantidade de testes no Xray

Cada caso aprovado gera uma issue Test, com seus próprios passos Action, Data e Expected Result. Oito casos independentes aprovados geram oito issues, todas vinculadas à história. O agente envia os IDs aprovados e o servidor rejeita rascunhos que omitam algum desses IDs. A confirmação mostra quantas issues serão criadas ou atualizadas. O servidor confere a lista informada pelo agente; não tem acesso independente à conversa.

### Contexto automático com Teamwork Graph

Integração opcional pelo MCP oficial Atlassian, conectado à mesma IDE. Execute `node scripts/configure-atlassian.js`, inicie `atlassian-context` e faça login na Atlassian. Reinicie o Assistente de QA para carregar as instruções de busca automática. Consulte o [guia de contexto](docs/09-contexto-teamwork-graph.md). Acesso e créditos dependem da organização; autenticação e consulta real devem ser verificadas na IDE.

### Casos parametrizados e datasets

O agente analisa automaticamente se convém usar dataset antes de apresentar os testes. A recomendação explica o motivo e informa issues e iterações planejadas. Mesmo fluxo e lógica de validação, variando dados: dataset. Caminhos ou regras diferentes: casos separados. Uma história pode combinar as duas opções. A decisão é apresentada na revisão normal do QA, sem uma aprovação adicional; é uma análise do modelo orientada pelas fontes, não uma classificação garantida pelo servidor.

Quando apenas os dados mudam, o assistente deve propor uma estrutura de teste com parâmetros (por exemplo, `${relatorio}`) e uma tabela de dataset. Cinco relatórios com o mesmo fluxo representam um caso, uma issue e cinco iterações. Casos com regras ou fluxos distintos continuam separados. O publicador grava o dataset nativo no nível do Test e confere os valores exportados antes de concluir. Passos e dados integram a mesma aprovação. Datasets existentes diferentes não são sobrescritos. Integração validada com APIs simuladas; validação real do dataset ainda pendente. Veja [o guia Xray](docs/08-publicacao-xray.md).
