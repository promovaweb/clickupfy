---
name: clickupfy-setup
description: Configura o ClickUpfy no projeto, instala skills com npx, cria o MCP e confere perfis, arquivos e permissões locais.
---

# Configurar o ClickUpfy

Use esta skill quando um projeto ainda não tiver a integração do ClickUpfy ou
quando perfis, skills, MCP ou arquivos locais precisarem de revisão.

## Fluxo

1. Leia as instruções do projeto e execute `clickupfy doctor`.
2. Quando não houver perfil válido, execute `clickupfy setup` em terminal
   interativo. Perfis do ClickUpfy 0.9.0 são importados sozinhos na primeira
   execução; `clickupfy account import` repete a importação. Não exponha a API key em arquivos, comandos compartilhados ou
   logs.
3. Instale ou reconcilie as skills pelo gerenciador oficial:

   ```bash
   clickupfy agent skill install
   ```

   O comando usa `npx skills add`, mantém `skills-lock.json` e instala somente
   as skills do ClickUpfy para `codex`, `claude-code` e `antigravity-cli`.
4. Com os IDs confirmados de account, workspace, Space e List, inicialize o
   MCP do projeto:

   ```bash
   clickupfy agent install --account <perfil> --workspace <id> --space <id> --list <id>
   ```

   Para gravar uma entrada com nome próprio também no Gemini e no OpenCode,
   use `clickupfy mcp setup`. Para Antigravity CLI (`agy`), selecione
   `--clients antigravity --name <nome-unico>`: o destino é global,
   `~/.gemini/config/mcp_config.json`, mesmo com `--project`. Sem seleção
   explícita, o setup mantém apenas os quatro clientes locais.
   Não substitua uma entrada global de outro projeto; use `--force` somente
   para atualizar a entrada solicitada.

5. Execute `clickupfy doctor`, `clickupfy agent skill list` e `npx skills list`
   para conferir a configuração, a origem das skills e o servidor MCP.

## Regras

- Preserve entradas existentes em `.mcp.json`, `.codex/config.toml` e
  `~/.gemini/config/mcp_config.json`.
- Com `--global`, confira se o agy carregou as skills; seu cadastro em
  `~/.gemini/config/skills.json` não é alterado pelo ClickUpfy.
- Use IDs reais confirmados pelo CLI. Não adivinhe workspace, Space, Folder ou
  List.
- Repita o setup sem substituir perfis, credenciais ou configurações de outro
  projeto.
- Informe arquivos criados, arquivos preservados e qualquer pendência.
