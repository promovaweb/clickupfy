# Use as skills para agentes

## Classificação

| Campo | Valor |
| --- | --- |
| Natureza | normativo |
| Escopo | instalação e responsabilidades das skills distribuídas |
| Autoridade | assets embutidos no binário e contrato de agent install |

## O catálogo incluído

O binário inclui as seguintes skills.

| Skill | Responsabilidade |
| --- | --- |
| `clickupfy-setup` | Configuração de perfil, skills e MCP do projeto. |
| `clickupfy-dev` | Consulta e atualização do trabalho diário de software. |
| `clickupfy-custom-fields` | Descoberta de campos e opções, preenchimento e remoção de valores em tarefas. |
| `clickup-issue-create` | Criação de tarefa, subtarefas e checklists sem executar a implementação. |
| `clickup-issue-implement` | Execução acompanhada por plano, comentários, tempo, testes e status. |
| `clickupfy-release` | Preparação e acompanhamento de versões e artefatos. |

As skills são instruções. Elas usam o CLI ou o MCP disponível, mas não contêm
credenciais.

## Inspecione antes de instalar

```bash
clickupfy agent skill list
clickupfy agent skill show clickupfy-dev
```

`list` apresenta o catálogo com nome e descrição. `show` imprime a fonte
embutida da skill, útil para revisar permissões e fluxo antes da instalação. As
skills são mantidas em português do Brasil.

## Preencha um campo da tarefa

Peça ao agente, por exemplo, “Na tarefa de revisão, mude o campo *Canal* para *Blog*”. A skill `clickupfy-custom-fields` lê a tarefa, identifica a List e busca a opção *Blog* pelo ID cadastrado no campo. Depois de gravar, o agente relê a tarefa e informa o valor encontrado. Se houver dois campos *Canal* compatíveis, ele apresenta as opções para você escolher.

Para consultar apenas o valor atual, peça “Qual é o canal desta tarefa?”. Para limpar o valor, indique o campo e a tarefa. Você pode ler o procedimento completo no terminal.

```bash
clickupfy agent skill show clickupfy-custom-fields
```

## Configure o projeto

Use `$clickupfy-setup` para preparar um repositório novo ou revisar uma
integração existente. A skill executa `clickupfy doctor`, orienta o perfil com
`clickupfy setup` quando necessário, instala as skills por `npx skills add` e
cria o MCP somente depois de confirmar os IDs do ClickUp.

## Instale no projeto

Na raiz do repositório, o ClickUpfy delega a instalação ao gerenciador
`skills`:

```bash
clickupfy agent skill install
```

As skills entram em `.agents/skills/` e o gerenciador registra a origem em
`skills-lock.json`. Esse modo mantém a configuração próxima ao projeto e
permite versionar as instruções.

Para instalar nos catálogos globais dos três agentes:

```bash
clickupfy agent skill install --global
```

Para instalar só algumas skills, informe os nomes:

```bash
clickupfy agent skill install clickupfy-dev clickup-issue-implement
```

Prefira a instalação local quando os projetos usam versões ou instruções diferentes.
Consulte a instalação efetiva com:

```bash
npx skills list
npx skills list --global
```

`--force` é aceito por compatibilidade. A atualização passa pelo próprio
`npx skills add`, que mantém o lockfile e os caminhos canônicos.

Para instalar as skills e, no mesmo passo, gravar o servidor MCP do projeto:

```bash
clickupfy agent install --space 10 --list 30
```

`agent init` é o alias do mesmo comando.

## Crie uma issue sem implementá-la

Peça explicitamente a skill de criação:

```text
Use $clickup-issue-create para transformar esta solicitação em uma tarefa no
ClickUp. Crie subtarefas e checklists de teste, mas não implemente o trabalho.
```

A skill deve obter os status da List, redigir a descrição em Markdown, criar a
tarefa principal e materializar subtarefas e checklists recursivos. A criação
não autoriza editar código nem marcar validações como concluídas.

## Implemente uma issue existente

```text
Use $clickup-issue-implement para executar a tarefa <task-id> até a validação
final.
```

O fluxo lê a tarefa inteira e monta um plano visível. Depois registra o início
e as datas (com time tracking quando aplicável), percorre subtarefas e
checklist items e publica checkpoints. Um item de teste só é resolvido depois
que o comando correspondente passa.

A conclusão exige releitura do estado remoto, regressão aplicável e um status
terminal existente na List.

## Use a skill diária

`clickupfy-dev` é adequada para consultas e mutações pontuais:

```text
Use $clickupfy-dev para ler a tarefa <task-id>, publicar o resultado dos testes
e marcar apenas o checklist correspondente.
```

Escopo e autorização continuam limitados pela instrução recebida, sem que a
skill transforme uma consulta em implementação completa.

## Prepare uma release

`clickupfy-release` lê a documentação de release do próprio repositório e
acompanha versão, changelog, validações e artefatos. Ela não deve ser instalada
como instrução genérica em projetos que apenas consomem o CLI.

## Leia a documentação embutida

Um agente sem acesso ao repositório pode ler a documentação pelo próprio
binário:

```bash
clickupfy --skill
clickupfy --skill mcp
clickupfy skill cli
```

Agora veja como essas skills acessam o ClickUp pelo
[servidor MCP](mcp.md).

## Claude Code, Codex e Antigravity CLI

`agent skill install` seleciona `codex`, `claude-code` e `antigravity-cli`
no gerenciador `skills`; `agent skill list --json` informa esses nomes em
`skills[].agents`. O gerenciador usa `.agents/skills/` no projeto para
Codex e agy e `.claude/skills/` para Claude Code. Com `--global`, os
destinos são `~/.codex/skills/`, `~/.claude/skills/` e
`~/.gemini/antigravity-cli/skills/`. O cadastro global do agy também usa
`~/.gemini/config/skills.json`; confirme na sessão se o catálogo global
foi carregado. O ClickUpfy não altera esse cadastro diretamente.

Neste repositório, a fonte fica em `.codex/skills/`, com links em
`.agents/skills/` e `.claude/skills/`. `AGENTS.md` e `CLAUDE.md` são
idênticos e ficam abaixo de 24.000 bytes.
