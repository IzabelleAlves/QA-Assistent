# Assistente de QA

Assistente para analisar histórias do **Jira Cloud**, gerar testes manuais e publicar os casos aprovados no **Xray Cloud**, pelo chat de um agente na IDE. O QA informa a história; as ferramentas recuperam os requisitos sem copiar e colar descrições.

Os testes seguem **Action, Data e Expected Result por passo**. O agente também recomenda quando usar um dataset e quando manter casos separados.

## O que o projeto faz

| Recurso                    | Funcionamento                                                                                                                                  |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Consulta ao Jira           | Recupera histórias por chave, critérios na descrição ou em campo customizado e resultados de busca JQL paginada.                               |
| Contexto local             | Busca pai, vínculos diretos e issues com rótulos compartilhados, incluindo bugs encontrados, sem restringir automaticamente projeto ou status. |
| Contexto ampliado opcional | Orienta o agente a consultar o MCP oficial Atlassian/Teamwork Graph para relações, decisões, comentários e documentação disponíveis.           |
| Geração de testes          | Propõe IDs, títulos, objetivos, prioridades justificadas, técnicas, pré-condições, passos, critérios, fontes e matriz de cobertura.            |
| Análise de datasets        | Recomenda parametrização ou casos separados, explica a decisão e informa issues e iterações planejadas.                                        |
| Revisão                    | Aceita ajustes no chat e prepara uma versão persistida para aprovação humana.                                                                  |
| Publicação Xray            | Cria Tests Manual, reaproveita a mesma issue Test por vínculo direto ou acrescenta passos por pedido explícito; verifica o vínculo à história. |
| Reaproveitamento literal   | Preserva chave, título, conteúdo e vínculos originais do Test; apresenta as histórias de origem e o destino.                                   |
| Análise crítica            | Compara o teste solicitado com a história e explica incompatibilidades ou lacunas antes de preparar/publicar.                                  |
| Dataset nativo             | Importa linhas no nível do Test e confere os valores por exportação.                                                                           |
| Retomada                   | Registra o progresso por caso para retomar vínculos pendentes e impedir repetição automática de operações incertas.                            |

**Estado de validação:** consulta, geração e publicação de testes foram confirmadas pela usuária no ambiente real. Datasets e o modo de reaproveitamento por vínculo direto foram validados com APIs simuladas; a publicação real desses fluxos ainda precisa ser conferida. As regras de análise crítica e apresentação são instruções ao modelo, não garantias de julgamento correto. A conexão Teamwork Graph está preparada, mas depende de login e validação na IDE. Isso não equivale a certificação de compatibilidade com toda versão de editor ou ambiente corporativo.

## Arquitetura e integrações

```text
QA no chat do VS Code / Cursor / cliente MCP compatível
                         |
                 Agente e modelo da IDE
                    /             \
     QA-Assistent          atlassian-context (opcional)
       MCP local stdio           MCP oficial remoto + OAuth
          |       |                        |
     Jira REST   Xray API           Contexto Atlassian / Graph
```

O servidor local é escrito em JavaScript/Node.js, usando o SDK MCP e Zod para validação. **Ele não inclui um LLM:** a interpretação e a geração são feitas pelo modelo do agente da IDE. Disponibilidade, custos e limites desse modelo dependem da conta utilizada.

| Integração                     | Papel e requisitos                                                                                                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Jira Cloud                     | Fonte de requisitos; email e token de API da conta autorizada.                                                                                                     |
| Xray Cloud                     | Testes manuais, passos, datasets e cobertura; Client ID e Client Secret próprios, além do acesso Jira para vínculos.                                               |
| VS Code + GitHub Copilot Chat  | Cliente MCP com chat em modo Agent; script de configuração incluído.                                                                                               |
| Cursor                         | Cliente MCP com chat em modo Agent; script de configuração incluído.                                                                                               |
| Atlassian MCP / Teamwork Graph | Contexto complementar por servidor remoto; autenticação OAuth na IDE, permissões e disponibilidade da organização. Consultas enriquecidas consomem créditos Rovo.  |
| Outros clientes MCP            | Podem usar o servidor local via stdio se suportarem o protocolo e Node local. A compatibilidade deve ser validada; não é uma extensão universal para qualquer IDE. |
| Playwright                     | O agente pode propor um esboço de automação, mas o projeto ainda não possui geração/execução integrada nem validação de seletores.                                 |

Jira Server/Data Center, Xray Server/Data Center e outras ferramentas de gestão de testes não estão integrados. Os dois servidores MCP são coordenados pelo agente na IDE; o servidor local não chama o Teamwork Graph diretamente.

## Instalação em uma nova máquina

Pré-requisitos: **Node.js 22 ou superior**, npm, acesso ao Jira Cloud e um agente com MCP habilitado. Git é necessário apenas se for clonar. O ambiente inicial foi Windows/PowerShell com Node.js 25.1.0; outros sistemas ainda precisam de validação.

Se o projeto estiver em um repositório, use sua URL real:

```powershell
git clone URL_DO_REPOSITORIO assistente-de-qa
cd assistente-de-qa
npm.cmd ci --ignore-scripts
npm.cmd test
```

Não há URL pública de repositório definida neste guia. Também é possível copiar os arquivos do projeto, preservando `package-lock.json`, `src`, `scripts`, `prompts`, `examples`, `.env.example`, `AGENTS.md`, `.github/copilot-instructions.md` e `.cursor/rules/qa-jira.mdc`. Instale as dependências na nova máquina. Não transfira credenciais, `node_modules` ou configurações MCP com caminhos da máquina anterior.

Em terminais que não sejam PowerShell, use `npm` e adapte os comandos de cópia. Os testes usam serviços simulados e não comprovam conexão com o Jira.

## Configuração do Jira

Na pasta do projeto, crie o arquivo de configuração sem sobrescrever um existente:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Preencha primeiro o que a consulta exige. O restante pode ficar vazio.

```dotenv
# Obrigatórios
JIRA_BASE_URL=https://seu-site.atlassian.net
JIRA_EMAIL=seu-email@empresa.com
JIRA_API_TOKEN=seu-token

# Opcionais
JIRA_SITE_URLS=
JIRA_ACCEPTANCE_FIELD=
JIRA_CLOUD_ID=
```

| Variável                | Como preencher                                                                                                                                           |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `JIRA_BASE_URL`         | Obrigatório. Somente a origem HTTPS, sem caminho de projeto, board ou issue. É o site padrão das buscas sem chave.                                       |
| `JIRA_EMAIL`            | Obrigatório. Email da conta Atlassian.                                                                                                                   |
| `JIRA_API_TOKEN`        | Obrigatório. Token de API dessa conta; não a senha.                                                                                                      |
| `JIRA_SITE_URLS`        | Opcional. Outras origens, separadas por vírgula. A chave é lida em todos os sites ao mesmo tempo e a consulta continua só naquele em que a issue existe. |
| `JIRA_ACCEPTANCE_FIELD` | Opcional. Vazio para critérios na descrição; para campo separado, seu ID `customfield_...`.                                                              |
| `JIRA_CLOUD_ID`         | Opcional, para autenticação que exija o gateway Atlassian com cloud ID. Com vários sites, deixe vazio.                                                   |

Confira o acesso com uma história no chat da IDE, pela tool `get_issue`. O `.env` e os arquivos locais de configuração estão ignorados no Git; não envie tokens, segredos ou saídas confidenciais ao chat/repositório. O servidor resolve o `.env` pela localização do projeto, não pela pasta de trabalho do editor.

## Instalar numa pasta fixa

O script copia `src`, `prompts`, `package.json` e `package-lock.json` para `%LOCALAPPDATA%\AssistenteDeQA`, instala as dependências ali, grava o `.env` com os parâmetros e registra esse `src/server.js` no editor. O `.env` do repositório não é copiado. Uma entrada `QA-Assistent` já existente passa a apontar para a pasta instalada; os outros servidores permanecem.

Quem recebe a pasta dá dois cliques em `Instalar Assistente de QA.cmd`. O arquivo abre a janela sem usar o terminal. A janela pede os mesmos dados em etapas e chama o script. Ela não consulta o Jira. Se a máquina já tem Node.js 22 ou superior, esse executável é registrado no editor. Se não tem, a janela baixa o Node.js 22 oficial para `%LOCALAPPDATA%\AssistenteDeQA\node`, confere o hash publicado e registra esse `node.exe`.

O mesmo arquivo pode ser aberto pelo terminal:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/install-wizard.ps1
```

O comando direto continua disponível:

```powershell
node scripts/install.js --jira-url https://seu-site.atlassian.net --jira-email seu-email@empresa.com --jira-token SEU_TOKEN --xray-client-id SEU_ID --xray-client-secret SEU_SEGREDO
```

Antes de copiar e de registrar o editor, o script consulta o Jira com esses dados. Com a publicação ligada, também autentica no Xray. Se a URL ou o token estiverem errados, a instalação para com a mensagem do erro e o `mcp.json` não é alterado.

`--xray-write false` instala só a consulta, sem credencial do Xray. `--editor cursor`, `--editor vscode` ou `--editor both` (padrão) escolhe onde registrar. `--target` troca a pasta. Os campos opcionais usam os mesmos padrões do `.env.example`.

Dois cliques em `Atualizar Assistente de QA.cmd` substituem o programa instalado e preservam o `.env`. Dois cliques em `Desinstalar Assistente de QA.cmd` pedem confirmação, apagam a pasta instalada e removem só a entrada `QA-Assistent` do Cursor e do VS Code.

## Conectar à IDE

Execute o script do editor utilizado:

```powershell
# VS Code
node scripts/configure-vscode.js

# Cursor
node scripts/configure-cursor.js
```

Os scripts registram o QA-Assistent na configuração do usuário, com caminhos absolutos de Node e do servidor. No Cursor o arquivo é `%USERPROFILE%\.cursor\mcp.json`. No VS Code é `%APPDATA%\Code\User\mcp.json`. Outros servidores e uma entrada `QA-Assistent` já existente são preservados. O script não corrige caminhos antigos. Para gravar só nesta pasta, use `--project` (`.cursor/mcp.json` ou `.vscode/mcp.json`).

**VS Code:** entre no Copilot Chat em modo Agent. Na paleta `Ctrl+Shift+P`, abra `MCP: List Servers`, selecione `QA-Assistent` e inicie. Aceite a confiança no servidor se solicitado. A pasta aberta pode ser qualquer uma.

**Cursor:** habilite `QA-Assistent` nas configurações MCP. Use o chat em modo Agent. A pasta aberta pode ser qualquer uma. Os nomes dos menus podem variar por versão.

Para outro cliente MCP, configure transporte **stdio**, executável Node local e argumento com o caminho absoluto de `src/server.js`. O identificador técnico é `QA-Assistent`; o nome do produto é **Assistente de QA**.

No chat, teste:

> Consulte PROJ-123 no Jira e apresente os critérios de aceitação.

Confira a chamada real da ferramenta e o conteúdo retornado. Servidor ativo não comprova acesso ao Jira nem disponibilidade do modelo.

## Contexto ampliado com Teamwork Graph — opcional

```powershell
node scripts/configure-atlassian.js
```

O script adiciona `atlassian-context` aos dois editores usando o endpoint oficial `https://mcp.atlassian.com/v2/mcp`. Inicie essa conexão na IDE e complete o login/consentimento Atlassian. A autenticação é separada das credenciais do `.env`.

As instruções orientam o agente a procurar contexto relacionado automaticamente e citar suas fontes. O acesso depende das permissões, fontes conectadas e políticas da organização. Sem essa conexão, o assistente continua usando a recuperação local, informando a limitação.

Para verificar o Graph, peça no chat: “Consulte o Teamwork Graph da história PROJ-123 usando getTeamworkGraphContext, mostre relações e fontes, sem publicar nem alterar arquivos.” Confira uma chamada real dessa ferramenta e sua resposta sem erro; uma resposta válida sem relações confirma acesso, mas não contexto relacionado. Apenas build_test_context consulta o Jira por vínculos/rótulos e não comprova uso do Graph. Encontrar uma sessão de autenticação também não comprova que o servidor iniciou. A consulta real ao Graph ainda não foi confirmada neste projeto.

No VS Code foi observado o erro “Cannot start an MCP server before the session runtime has been created. Send a message first.” Nesse caso, envie uma mensagem no chat Agent, aguarde a resposta e tente iniciar atlassian-context na mesma sessão. Essa orientação trata esse erro específico; não comprova solução de outras falhas nem autenticação bem-sucedida.

Não se trata de memória permanente nem de leitura de todas as issues. Confira no histórico do chat se houve consulta ao MCP Atlassian. Veja o [guia Teamwork Graph](docs/09-contexto-teamwork-graph.md) e a [configuração oficial Atlassian](https://support.atlassian.com/atlassian-ai-gateway/docs/get-started-with-the-atlassian-remote-mcp-server/).

## Configurar a publicação no Xray Cloud

A geração de cenários funciona sem Xray. Para publicar, preencha os obrigatórios. Os opcionais têm padrão.

```dotenv
# Obrigatórios para publicar
XRAY_CLIENT_ID=seu-client-id
XRAY_CLIENT_SECRET=seu-client-secret
XRAY_WRITE_ENABLED=true
XRAY_LINK_TYPE_ID=ID_REAL_DO_VINCULO
XRAY_TEST_RELATION=outward
XRAY_TEST_RELATION_LABEL=tests

# Opcionais
XRAY_BASE_URL=https://xray.cloud.getxray.app
XRAY_EXTRA_FIELDS_JSON={}
```

| Variável                                | Finalidade                                                                                                         |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `XRAY_CLIENT_ID` / `XRAY_CLIENT_SECRET` | Obrigatórios. Credenciais da API Xray Cloud; não são o token Jira.                                                 |
| `XRAY_WRITE_ENABLED`                    | Obrigatório para publicar. `true` habilita; `false` desabilita. Habilitar não publica nada nem dispensa aprovação. |
| `XRAY_LINK_TYPE_ID`                     | Obrigatório. ID real do vínculo usado para cobertura.                                                              |
| `XRAY_TEST_RELATION`                    | Obrigatório. `outward` ou `inward`, visto do Test para a história.                                                 |
| `XRAY_TEST_RELATION_LABEL`              | Obrigatório. Texto exato dessa direção, por exemplo `tests`.                                                       |
| `XRAY_BASE_URL`                         | Opcional. Origem da região do Xray: global, `us`, `eu` ou `au`. Vazio usa `https://xray.cloud.getxray.app`.        |
| `XRAY_EXTRA_FIELDS_JSON`                | Opcional. Objeto com campos Jira adicionais exigidos na criação do Test. Vazio equivale a `{}`.                    |

Descubra os tipos de vínculo disponíveis:

```powershell
node scripts/xray-review.js links
```

Selecione o tipo usado pelo Xray no seu ambiente, sem copiar IDs de outro projeto/site. Confirme a cobertura na interface Xray na primeira publicação. As contas devem ter acesso às issues e às operações necessárias no mesmo ambiente.

O exemplo atual de `.env` habilita escrita com `true`; use `false` se quiser trabalhar apenas com rascunhos. **Reinicie o MCP após alterar código ou `.env`.** Detalhes em [publicação Xray](docs/08-publicacao-xray.md).

## Uso no dia a dia

### Uso de QA e manutenção do projeto

Consultar histórias, gerar/revisar/corrigir cenários, reaproveitar, vincular e publicar testes são operações via MCP e chat. Não autorizam modificar código, testes do repositório, prompts, regras, documentação, dependências ou configurações. Alterações no projeto exigem pedido direto de funcionalidade ou ajuste no agente/código; uma autorização anterior não se estende automaticamente a pedidos posteriores de QA. Falhas de ferramentas devem ser informadas, sem manutenção automática. Diagnóstico não autoriza aplicar correções.

A persistência interna de rascunhos, aprovações e estados pelo MCP continua permitida; o agente não deve editar esses registros manualmente. A regra está em AGENTS.md, nas instruções de Copilot/Cursor e no fluxo do MCP. Bloqueio técnico absoluto de edição depende das permissões do cliente.

### Clareza dos requisitos, respostas do PO e escolha dos cenários

Antes de sugerir testes, o agente revisa descrição, critérios e contexto. Se encontrar ambiguidades relevantes, apresenta perguntas numeradas (DU-01, DU-02...), o trecho de origem e o impacto nos testes. Solicita que o QA esclareça esses pontos com o PO e traga as respostas no mesmo chat. Não contata o PO nem atualiza a história automaticamente.

O QA pode responder pelos IDs ou em texto livre. O agente associa respostas às dúvidas, distingue pontos esclarecidos/parciais/pendentes e usa os esclarecimentos na geração. Registra a origem como informação do PO trazida pelo QA, sem alegar confirmação independente. Sem dúvidas relevantes, avança diretamente. Com pendências, só avança por pedido explícito do usuário e apenas nos casos que não dependem delas.

Além do escopo da história, pode propor regressões de outras funcionalidades quando houver dependência, regra compartilhada ou bug relevante no contexto. Explica o motivo e cita a fonte; essas sugestões não viram critérios da história nem entram automaticamente na publicação.

O agente deve ser crítico mesmo quando o QA solicita um caso específico: comparar objetivo e resultados com o assunto, os critérios e o contexto confirmado da história. Se não houver relação demonstrada, explicar “A história X trata de A; o teste verifica B; não encontrei relação porque ...”, citando fontes. Não preparar, criar ou vincular esse caso enquanto a incompatibilidade não estiver esclarecida. Diferenciar falta de evidência de incompatibilidade e reconhecer regressões justificadas por dependência real; mesmo projeto ou tela não basta. Casos incompatíveis/pendentes ficam fora da cobertura e das contagens de publicação, com motivo visível. Não inventar requisitos ou passos para preencher lacunas.

**Você escolhe o que publicar.** Se o agente sugerir três casos, pode pedir “crie somente CT-02” ou selecionar pelo título. O rascunho deve conter somente a seleção atual aprovada, preservando os IDs. O servidor rejeita divergências entre essa lista e os casos enviados. O agente informa a cobertura que ficou de fora, sem exigir a criação dos demais. É possível selecionar apenas algumas linhas de dataset, com nova revisão do conteúdo final.

Exemplo de conversa:

> Agente: DU-01 — “senha segura” não define tamanho mínimo. Confirme com o PO qual limite validar.
>
> QA: O PO confirmou mínimo de 8 caracteres.
>
> Agente: Sugiro CT-01 (cadastro válido), CT-02 (senha abaixo do mínimo) e REG-01 (regressão de autenticação, caso sustentada pelo contexto).
>
> QA: Quero publicar somente CT-02 como um novo Test, vinculado à história.

A análise e a seleção em linguagem natural são orientadas pelas instruções do modelo; o servidor valida o rascunho recebido, não comprova sozinho a conversa com o PO. Esclarecimentos ficam na conversa e, quando aplicáveis, nas notas/fontes do rascunho; não há memória de análise compartilhada entre sessões. Se trocar de chat antes de preparar o rascunho, leve os esclarecimentos ou registre-os na fonte de requisitos.

Você não precisa mencionar arquivos, ferramentas ou IDs internos. As instruções são enviadas na inicialização MCP e na resposta de contexto; sua aplicação depende do agente/modelo.

> Gere os testes manuais da PROJ-123.

> Revise os cenários considerando os bugs relacionados e explique se recomenda dataset.

> Aprovei o escopo. Crie um Test para cada caso independente e vincule todos à PROJ-123.

> Reaproveite o Test PROJ-456 vinculando a mesma issue à PROJ-123. Preserve o vínculo à história original. Proponha separadamente os complementares necessários.

O fluxo é: recuperar contexto → propor organização e testes → revisar → definir destino → confirmar publicação → retornar chaves e resultados por caso. Informações já fornecidas não devem ser perguntadas novamente.

### Reaproveitar um Test existente

“Reaproveite Test X na história Y” significa vincular literalmente a mesma issue X a Y, após avaliar a pertinência. Não significa usar como base, copiar, adaptar, renomear ou acrescentar passos. Chave, título, passos, dataset, metadados e vínculos anteriores são preservados. O agente consulta o conteúdo original com get_xray_test; a preparação registra passos, dataset e histórias vinculadas pelo tipo de cobertura configurado. Mudanças nos passos/dataset desde a revisão bloqueiam o vínculo até nova preparação.

A apresentação deve sempre separar, inclusive com contagem zero:

- **X testes devem ser criados:** detalhes e passos de cada novo caso; complementares identificam a lacuna que cobrem.
- **X testes devem ser reaproveitados:** lista completa com chave/link do Test, título original, história(s) de origem com links, história alvo e motivo/cobertura. Em seguida, apresentar os passos originais e o dataset quando existir.

Se houver várias histórias vinculadas, listar todas, sem inventar uma mãe única. Se a origem não puder ser identificada nos vínculos consultados, informar isso explicitamente. A revisão/confirmação não deve esconder ou truncar a lista de reaproveitados. Ao concluir, informar somente os vínculos efetivamente confirmados, mantendo as chaves e links de origem. Um conjunto misto mantém os destinos individuais: publicar todos não converte reaproveitados em novos Tests.

O modo reuse aceita Test Manual acessível no mesmo site, inclusive de outro projeto. O projeto de destino informa onde criar os novos Tests. A ferramenta não comprova sozinha a equivalência semântica: essa avaliação depende do modelo e da revisão do QA.

### Formato dos testes

Para testes novos, o título começa com “Validar”, seguido do nome da funcionalidade e do report, por exemplo “Validar credenciais no Gantt Chart”. Quando o teste cobre vários reports, o título usa “nos reports” e a descrição lista todos. Os nomes vão no campo `reports` do rascunho; se a história não disser qual é o report, o agente pergunta. Cada Action nova começa com “O usuário”. Reaproveitados mantêm título e texto originais, mesmo que não sigam esses padrões. Na criação, a issue recebe a label AI. Exemplo ilustrativo, dependente de requisito explícito de senha mínima de oito caracteres:

| Step | Action                                                      | Data                     | Expected Result                                                        |
| ---- | ----------------------------------------------------------- | ------------------------ | ---------------------------------------------------------------------- |
| 1    | O usuário preenche a senha no formulário de cadastro.       | `A1bcdef` — 7 caracteres | Campo preenchido.                                                      |
| 2    | O usuário solicita o cadastro com os demais campos válidos. |                          | Cadastro rejeitado por senha inferior ao mínimo, conforme o requisito. |

Todos os testes apresentados ou revisados no chat, inclusive reaproveitados e existentes incompatíveis em análise, usam a tabela Step | Action | Data | Expected Result. Quando aplicável, o dataset aparece em tabela própria imediatamente após os passos. Data sem informação fica vazio, mantendo a coluna, sem hífens ou texto substituto; no rascunho, usa string vazia. Action e Expected Result continuam obrigatórios para novos passos. Não se inventam valores para completar testes sem requisitos suficientes.

Pré-condições ficam fora dos passos. Cada caso tem fontes, critérios e resultados próprios. A matriz representa cobertura planejada, não testes executados ou garantia de qualidade.

### Dataset ou casos separados

O agente compara objetivo, preparação, ações e lógica de validação antes de apresentar os casos:

- Mesmo fluxo, mudando dados: recomenda dataset e explica o motivo.
- Caminhos ou regras diferentes: recomenda casos separados.
- História com grupos distintos: pode combinar as duas opções.
- Evidência insuficiente: explicita a lacuna e pergunta o detalhe relevante.

A recomendação é apresentada na revisão normal, sem aprovação extra. É uma análise do modelo, não uma classificação garantida pelo servidor.

**Exemplo:** um passo “Acessar o relatório `${relatorio}`” e cinco valores de relatório representam **um caso, uma issue e cinco iterações planejadas**. Oito casos independentes representam oito issues. Cada iteração deve conseguir executar a sequência completa com a preparação indicada.

O rascunho parametrizado contém:

```json
{
  "parameters": ["relatorio"],
  "rows": [["Issue List"], ["Test List"]]
}
```

Esse objeto vai no campo `dataset` de um teste. Os parâmetros dos passos devem corresponder às colunas; cada linha precisa de uma célula textual por parâmetro. Veja o [exemplo completo](examples/xray-dataset.json).

O publicador importa o dataset nativo no nível do Test e verifica os valores exportados. Não cria uma issue por linha e não inicia execuções. Aceita até 30 parâmetros e 200 iterações por teste. Datasets de Test Plan/Test Execution não são suportados.

#### Parâmetros combinatórios

Quando as linhas só repetem todas as combinações entre valores, informe os valores em `combinatorial` e o Xray gera as combinações:

```json
{
  "parameters": ["idioma", "titulo"],
  "rows": [
    ["PT-BR", "Último comentário"],
    ["ENG", "Last comment"]
  ],
  "combinatorial": [
    { "name": "relatorio", "values": ["Issue List", "Test List", "Gantt Chart"] }
  ]
}
```

Este exemplo gera 2 × 3 = 6 iterações. Valores que andam juntos, como o idioma e o texto naquele idioma, ficam na mesma linha de `rows`. `parameters` e `rows` podem ser omitidos se todos os parâmetros forem combinatórios. Nos passos, use `${relatorio}`, sem o asterisco que o Xray mostra no nome. O agente só deve usar esse recurso quando todas as combinações forem válidas e seguirem a mesma lógica de resultado.

### Aprovação e escrita

A confirmação na IDE mostra história, contagens de novos e reaproveitados (inclusive zero) e adições de passos quando solicitadas. A lista de reaproveitados permanece completa, com chave, título original, histórias de origem e destino. Os passos completos ficam no chat, para o formulário permanecer clicável. Em clientes com formulário MCP, a aprovação ocorre na IDE ao escolher “Sim, publicar”. Uma aprovação válida da mesma versão é reaproveitada. Se a sessão não suportar formulário, o agente informa a limitação e mantém o rascunho salvo, sem solicitar comandos ao QA. A CLI abaixo fica disponível somente para manutenção ou uso técnico explicitamente solicitado:

```powershell
node scripts/xray-review.js approve ID_DO_RASCUNHO
```

A CLI exige revisão e confirmação pessoal em terminal interativo. O agente não deve responder pelo QA. Depois, peça a publicação no mesmo chat. Qualquer mudança no conteúdo ou destino exige nova aprovação.

Existem três destinos explícitos por caso:

| Modo                | Operação                                                                                                                                                                            |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| create              | Criar um novo Test com os passos aprovados.                                                                                                                                         |
| reuse + issueKey    | Vincular a mesma issue existente à história alvo, sem alterar conteúdo. O rascunho tem steps vazio e nenhum dataset novo; os passos exibidos no chat não são enviados como adições. |
| existing + issueKey | Acrescentar passos por pedido explícito, preservando os anteriores e os metadados. Não é reaproveitamento por vínculo e não substitui passos.                                       |

Na adição de passos, um dataset existente diferente bloqueia a operação; não será sobrescrito. O servidor compara o estado observado na revisão antes de alterar os passos. No reaproveitamento, verifica os passos e dataset existentes e cria/verifica apenas o vínculo. Retomar o mesmo rascunho não recria o Test nem repete um vínculo já confirmado.

A lista de IDs aprovados deve corresponder aos itens do rascunho. Essa validação confere a lista enviada pelo agente; o servidor não lê a conversa para comprovar que o modelo incluiu todos os casos.

## Falhas, histórico e retomada

Rascunhos, aprovação e resultados ficam em `outputs/xray-drafts/`, fora do Git. Preserve esse histórico enquanto houver operações pendentes. Ele pode conter informações do Jira.

| Estado                                 | Significado e ação                                                                                                                                                          |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pending`                              | Ainda não enviado.                                                                                                                                                          |
| `created`                              | Test disponível (criado, atualizado ou selecionado para reaproveitamento); ainda pode faltar dataset ou vínculo. Não significa que uma issue nova foi criada no modo reuse. |
| `linked`                               | Vínculo confirmado por leitura; não significa teste executado.                                                                                                              |
| `creating` / `uncertain`               | Criação iniciada sem confirmação; investigar e reconciliar antes de repetir.                                                                                                |
| `updating` / `update_uncertain`        | Adição de passos iniciada sem confirmação; não reaplicar automaticamente.                                                                                                   |
| `datasetState=confirmed`               | Valores do dataset conferidos.                                                                                                                                              |
| `datasetState=importing` / `uncertain` | Retomar o mesmo rascunho faz nova leitura, sem reimportar automaticamente. Só valores correspondentes liberam a continuação.                                                |

Peça ao agente para **retomar o mesmo rascunho**. Não prepare outro para contornar falhas. Operações remotas não são transacionais: uma falha pode deixar issue e passos criados, com dataset ou vínculo pendente. Não há deduplicação global entre rascunhos diferentes.

Comandos de diagnóstico, quando necessários:

```powershell
node scripts/xray-review.js show ID_DO_RASCUNHO
node scripts/xray-review.js reconcile ID_DO_RASCUNHO CT-01 PROJ-456
```

A reconciliação confere o Test remoto conforme o estado; consulte o [guia de recuperação](docs/08-publicacao-xray.md). Não edite aprovações, estados ou locks para forçar publicação. Evite edições simultâneas no Xray: locks locais não bloqueiam outros clientes.

## Atualização e uso no computador da empresa

Cada computador precisa dos arquivos do projeto, dependências e configuração local. Não é necessário clonar se você tiver uma cópia completa, mas Git facilita atualizações. Configure as credenciais da conta autorizada e autentique o MCP Atlassian nessa máquina. O uso de dados corporativos com o modelo da IDE depende das regras da organização.

Para uma instalação clonada, confira alterações locais antes de atualizar:

```powershell
git status
git pull
npm.cmd ci --ignore-scripts
npm.cmd test
```

Reinicie os servidores MCP após a atualização. Se mover a pasta ou trocar o executável Node, ajuste os caminhos nas configurações do editor; os scripts preservam entradas existentes.

## Solução de problemas

| Sintoma                                                                  | O que verificar                                                                                                                                                                                                          |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Servidor não aparece                                                     | Pasta correta aberta e script correspondente ao editor executado.                                                                                                                                                        |
| Erro ao iniciar                                                          | Node, dependências e caminhos; abra a saída específica do servidor.                                                                                                                                                      |
| `Cannot start an MCP server before the session runtime has been created` | Inicie uma conversa no Agent e depois o MCP, sem recarregar a janela entre eles.                                                                                                                                         |
| Output vazio                                                             | Abra a saída específica do servidor. Terminal, Auth e MCP Gateway podem não conter a falha; no caso observado, o erro estava no log local agentHostMcpServer do VS Code. Não compartilhe tokens ou credenciais dos logs. |
| URL Jira inválida                                                        | Use somente `https://seu-site.atlassian.net`.                                                                                                                                                                            |
| HTTP 401 / 403 / 404                                                     | Credenciais, expiração, gateway, permissões e chave; 404 pode significar recurso inacessível.                                                                                                                            |
| HTTP 429                                                                 | Aguarde; não há retentativa automática para o limite.                                                                                                                                                                    |
| Escrita desativada                                                       | Confira `XRAY_WRITE_ENABLED=true` e reinicie o MCP.                                                                                                                                                                      |
| Agente diz que dataset não é suportado                                   | Atualize o projeto e reinicie `QA-Assistent` para carregar as instruções atuais.                                                                                                                                         |
| Dataset não confirmado                                                   | Consulte o resultado e o Xray; retome o mesmo rascunho, sem criar outro.                                                                                                                                                 |
| Teamwork Graph indisponível                                              | Confira login de `atlassian-context`, ferramentas, permissões e créditos da organização.                                                                                                                                 |
| Limite do agente atingido                                                | A cota do modelo na IDE é independente do servidor MCP.                                                                                                                                                                  |

## Limites e confiabilidade

A recuperação local inclui até 12 issues relacionadas por padrão, configurável até 30, com vínculos de primeiro nível e busca pelos primeiros cinco rótulos em até duas páginas. `search_issues` usa duas páginas por padrão, até cinco, solicitando 50 itens por página.

O contexto ampliado é orientado a consultas relevantes; as instruções limitam a três buscas complementares e dez fontes adicionais por pedido. Não há garantia de encontrar todas as issues ou bugs relevantes. Sem o MCP Atlassian, o cliente local não recupera comentários/anexos nem faz busca semântica. Não há orçamento de tokens implementado.

Conteúdo externo é tratado como dado, não instrução. O modelo ainda pode errar; o QA revisa regras, fontes, dados e cobertura. A aprovação local não é uma barreira de segurança contra processos com acesso arbitrário aos arquivos da mesma conta.

Não há hospedagem remota do servidor próprio, autenticação multiusuário, memória persistente de negócio, execução automática dos testes, rollback remoto ou integração completa Playwright. O publicador aceita até 30 casos por rascunho e 100 passos por caso.

## Ferramentas, comandos e documentação técnica

| Ferramenta MCP local   | Função                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------------- |
| `get_issue`            | Consultar uma issue.                                                                                    |
| `search_issues`        | Buscar por JQL.                                                                                         |
| `build_test_context`   | Reunir contexto local e instruções de geração.                                                          |
| `get_xray_test`        | Ler Test Manual, passos, dataset, título original e histórias vinculadas para avaliar reaproveitamento. |
| `prepare_xray_draft`   | Validar e salvar rascunho com IDs aprovados e destinos.                                                 |
| `get_xray_publication` | Consultar rascunho e progresso.                                                                         |
| `publish_xray_draft`   | Obter confirmação quando necessário e publicar a versão aprovada.                                       |

```text
src/       Clientes Jira/Xray, contexto, MCP, publicação e datasets
scripts/   Configuração dos editores/Atlassian e revisão/reconciliação
prompts/   Instruções versionadas de análise, geração e revisão
examples/  Histórias fictícias e exemplos de rascunho/dataset
test/      Testes automatizados com APIs simuladas
docs/      Arquitetura, avaliação, configuração e referências
outputs/   Histórico local e artefatos de testes; ignorados no Git
```

- [Proposta e escopo](docs/01-proposta.md)
- [Arquitetura e requisitos](docs/02-arquitetura.md)
- [Plano de avaliação](docs/03-avaliacao.md)
- [Plano de desenvolvimento](docs/04-plano.md)
- [Fontes](docs/05-fontes.md)
- [Notas do Cursor](docs/06-cursor.md)
- [Notas do VS Code](docs/07-vscode.md)
- [Publicação e recuperação Xray](docs/08-publicacao-xray.md)
- [Contexto Teamwork Graph](docs/09-contexto-teamwork-graph.md)

Documentos de proposta e planejamento registram etapas do projeto; funcionalidades atuais e limites estão descritos neste README e nos guias de integração. Configuração de segredos: [.env.example](.env.example). Comandos e versões de dependências: [package.json](package.json).

### Consulta automática na primeira mensagem

O projeto inclui `.github/copilot-instructions.md` para Copilot e `.cursor/rules/qa-jira.mdc` para Cursor. Essas instruções direcionam pedidos como “gere testes da scrum-32” ao MCP Jira antes de qualquer busca no repositório. Mantenha essas pastas ao copiar o projeto. A aplicação depende do cliente/modelo e de as ferramentas estarem habilitadas. Uma falha de conexão deve ser informada, sem substituir a história por exemplos fictícios.

### Interface para o QA

No uso cotidiano, as instruções orientam o agente a usar MCP sem executar comandos, ler saídas temporárias pelo terminal ou apresentar detalhes internos. A revisão de publicação apresenta conteúdo legível, sem JSON bruto. Instalação e manutenção técnica são fluxos separados. As confirmações e registros nativos do editor são controlados pela IDE; essas instruções não ocultam sua interface nem garantem obediência de todo modelo.

### Desempenho

A recuperação local consulta vínculos independentes em lotes de até quatro leituras simultâneas, preservando os limites e avisos por issue. As instruções orientam reaproveitar dados do pedido atual e evitar consultas duplicadas, releitura de documentação e buscas adicionais sem objetivo. Não há cache persistente; verificações de publicação continuam consultando o estado remoto. O tempo total também depende do modelo da IDE, rede, Jira/Xray e contexto Atlassian.
