# Exemplo de formato — elaboração ilustrativa, sem execução por IA

Fonte: história fictícia DEMO-1 de `story.json`. Este documento é um exemplo escrito durante a preparação do projeto, não evidência de geração automática.

## CT-001 — Validar aplicação de cupom ativo de 10% no Carrinho

- Objetivo: verificar o desconto no subtotal dos produtos.
- Tipo: positivo; técnica: partição de equivalência.
- Prioridade proposta: alta, por afetar o valor calculado.
- Fonte: DEMO-1, CA-1.
- Pré-condições: carrinho com subtotal de R$ 100,00 e cupom ativo de 10% disponível no ambiente.
- Estado: rascunho aguardando revisão.

| Step | Action                                             | Data                                       | Expected Result                              |
| ---- | -------------------------------------------------- | ------------------------------------------ | -------------------------------------------- |
| 1    | O usuário informa o cupom no campo correspondente. | Cupom ativo de 10% preparado para o teste. | Campo contém o cupom informado.              |
| 2    | O usuário solicita a aplicação do cupom.           |                                            | Desconto de R$ 10,00 e subtotal de R$ 90,00. |

## CT-002 — Validar rejeição de cupom expirado no Carrinho

- Tipo: negativo; técnica: partição de equivalência.
- Fonte: DEMO-1, CA-2.
- Pré-condições: subtotal de R$ 100,00 e cupom conhecido como expirado.
- Estado: rascunho aguardando revisão.

| Step | Action                                             | Data                                   | Expected Result                                                                           |
| ---- | -------------------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------- |
| 1    | O usuário informa o cupom no campo correspondente. | Cupom expirado preparado para o teste. | Campo contém o cupom informado.                                                           |
| 2    | O usuário solicita a aplicação do cupom.           |                                        | Cupom rejeitado e subtotal permanece R$ 100,00. O texto da mensagem não foi especificado. |

## Matriz preliminar

| Critério | Cenário  | Situação                                                 |
| -------- | -------- | -------------------------------------------------------- |
| CA-1     | CT-001   | Cobertura nominal proposta, a revisar                    |
| CA-2     | CT-002   | Cobertura nominal proposta, a revisar                    |
| CA-3     | Pendente | Falta definir rejeição ou substituição do primeiro cupom |

## Lacunas

Como arredondar centavos? Como tratar frete? Ao inserir um segundo cupom, o primeiro é substituído ou a operação é rejeitada? Qual regra define a expiração? O vínculo DEMO-2 existe no exemplo, mas seu conteúdo não foi disponibilizado; nenhum comportamento deve ser inferido apenas dessa chave.

Não inventar respostas para essas perguntas. Casos de fronteira de expiração e arredondamento dependem das regras correspondentes.
