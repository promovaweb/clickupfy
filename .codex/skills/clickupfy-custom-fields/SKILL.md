---
name: clickupfy-custom-fields
description: Consulte os campos personalizados do ClickUp, identifique opções e tipos e use o ClickUpfy para preencher, conferir ou limpar um valor em uma tarefa.
---

# Campos personalizados no ClickUpfy

## Localize o campo

No MCP, consulte `clickupfy_mcp_context` para identificar o perfil e a hierarquia do projeto. No CLI, use `--account <perfil>` quando precisar selecionar o perfil. Para consultar o valor de uma tarefa, leia `GetTask` e encontre o campo pelo `id` no array `custom_fields`. Guarde o ID interno da tarefa, o ID da List, o `custom_item_id` e o valor atual.

Para descobrir campos por localização, use a operação correspondente em `clickupfy api call`. O catálogo mostra a tool MCP equivalente em `clickupfy api describe <operação>`.

| Localização | Operação | Chave em `path` |
| --- | --- | --- |
| List da tarefa | `GetAccessibleCustomFields` | `list_id` |
| Folder | `getFolderAvailableFields` | `folder_id` |
| Space | `getSpaceAvailableFields` | `space_id` |
| Workspace | `getTeamAvailableFields` | `team_id` |

A List informa os campos acessíveis nela, inclusive os de Workspace. As consultas de Folder, Space e Workspace listam os campos definidos naquele nível. Para um campo restrito a um tipo de tarefa, peça `include_applied_objects` e compare o `object_id` das entradas de `object_type: 19` com o `custom_item_id` da tarefa. Em caso de nomes iguais, identifique o campo pelo UUID, tipo e opções. Peça a escolha se a ambiguidade persistir.

```bash
clickupfy api call GetAccessibleCustomFields --path '{"list_id":"123"}' --query '{"include_applied_objects":true}' --json
clickupfy api call GetTask --path '{"task_id":"abc123"}' --json
```

Os IDs dos exemplos são fictícios. Para localizar uma tarefa por ID personalizado, acrescente `--query '{"custom_task_ids":true,"team_id":123}'` à consulta `GetTask` e use o ID interno retornado nas próximas chamadas.

## Prepare o valor

Leia `type` e `type_config` do campo escolhido antes de montar o `body`. Estes formatos cobrem pedidos frequentes.

| Tipo | Como montar o corpo |
| --- | --- |
| `short_text`, `text`, `url`, `email` | Envie uma string em `value`, no formato do campo. |
| `number`, `currency`, `checkbox` | Use número ou booleano JSON conforme o tipo. Zero e falso são valores válidos. |
| `drop_down` | Resolva o nome em `type_config.options` e envie o `id` da opção. |
| `labels` | Envie os IDs de todas as opções desejadas. Para acrescentar uma, preserve os IDs atuais, pois a escrita substitui a seleção. |
| `date` | Converta a data no fuso solicitado em timestamp Unix em milissegundos. Para exibir a hora, inclua `"value_options":{"time":true}`. |
| `users`, `tasks` | Em `value`, use `add` ou `rem` com os IDs a alterar. IDs de usuários são numéricos e IDs de tarefas são strings. |

Para os demais tipos, consulte o contrato de escrita. Campos calculados e de votação são de leitura. Um campo de botão dispara uma ação ao receber `true`. Acione-o apenas quando o pedido incluir essa ação. [Tipos de campo](https://developer.clickup.com/docs/customfields) e [contrato de escrita](https://developer.clickup.com/reference/setcustomfieldvalue).

## Preencha ou limpe o valor da tarefa

Para conferir os parâmetros localmente, use `--dry-run`. A simulação valida o formato da chamada. A compatibilidade da opção com o campo depende da consulta à List e à tarefa.

```bash
clickupfy api call SetCustomFieldValue --path '{"task_id":"abc123","field_id":"campo-id"}' --body '{"value":"opcao-id"}' --dry-run
```

Para gravar o valor solicitado, use a mesma chamada com os IDs reais e sem `--dry-run`. No MCP, chame `clickupfy_api_v2_set_custom_field_value` com `path` e `body`. Se o valor atual já atende ao pedido, basta informar o resultado da leitura.

Para limpar o valor de um campo da tarefa, use `RemoveCustomFieldValue`. O campo e as opções continuam disponíveis na List. O CLI exige `--yes` e a tool MCP `clickupfy_api_v2_remove_custom_field_value` exige `confirm: true`.

```bash
clickupfy api call RemoveCustomFieldValue --path '{"task_id":"abc123","field_id":"campo-id"}' --yes --dry-run
```

Após a escrita, releia `GetTask` e compare o valor do mesmo UUID. Para dropdown, se a leitura trouxer um índice, resolva-o pelo `orderindex` das opções. Para labels, compare o conjunto de IDs. Ao limpar, confirme que o campo está sem valor, distinguindo `0` e `false` de ausência. Se a resposta da escrita se perder, consulte a tarefa antes de tentar novamente. Informe qual tarefa, campo e valor você conseguiu verificar.
