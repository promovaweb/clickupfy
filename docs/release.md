# Release

Toda alteração publicada sai com versão, changelog, tag e GitHub Release.

1. Atualize `version` em `package.json` e em `npm/package.json` (SemVer, o
   mesmo valor; o teste `tests/npm-wrapper.test.ts` e o workflow conferem).
2. Registre a mudança em `CHANGELOG.md`, no formato Keep a Changelog. Se o
   `README.md` mudou, rode `bun run npm:readme` para atualizar `npm/README.md`.
3. Rode `bun run validate`.
4. Commit: `release: <bin> vX.Y.Z`.
5. Tag: `git tag vX.Y.Z`.
6. Push da `main` e só desta tag: `git push origin main vX.Y.Z`. Tags de
   outras entregas ficam fora.
7. O workflow `release.yml` compila os binários para linux-x64, linux-arm64,
   darwin-x64, darwin-arm64 e windows-x64, gera `SHA256SUMS` e publica a
   GitHub Release com as notas do changelog.
8. Confira a release em `https://github.com/<org>/<repo>/releases/tag/vX.Y.Z`
   com os cinco binários e o `SHA256SUMS` (`gh release view vX.Y.Z`).
9. Publique o pacote npm pela máquina local, nunca pelo workflow. O pacote só
   traz o launcher, que baixa o binário desta release na primeira execução e
   confere o hash com o `SHA256SUMS`; por isso ele sai depois da release.
   Logado no npm como `contatopromovaweb`, no commit da tag:

   ```bash
   git checkout vX.Y.Z
   cd npm
   npm pack
   npm publish promovaweb-clickupfy-X.Y.Z.tgz --access public
   npm view @promovaweb/clickupfy version license
   ```

   O `npm view` pode levar alguns minutos para mostrar a versão nova. A
   release só está completa quando o npm mostra a mesma versão da tag.

Uma tag publicada nunca é movida. Correção posterior recebe nova versão.

## Sincronização do catálogo da API

O workflow `.github/workflows/api-drift.yml` compara toda segunda-feira às
09:00 UTC as cópias em `api/v2.json` e `api/v3.json` com as especificações
OpenAPI publicadas pelo ClickUp (também executável localmente com
`bun run api:drift`). Quando surgem operações novas, removidas, renomeadas
ou alteradas, ele abre ou atualiza a issue `ClickUp API drift` (label
`api-drift`).

Para fechar o drift em uma nova release (fluxo da spec 0014):

1. Baixe as especificações e regenere o catálogo com
   `bun run scripts/generate-api.ts --fetch`, preservando os nomes existentes
   de commands e tools MCP.
2. Atualize o arquivo `api/mapa-AAAA-MM-DD.csv`, `docs/opencli.json` (se o
   registry mudar) e a documentação que cita contagens ou operações afetadas.
3. Confirme `bun run api:drift` sem drift e `bun run validate` verde.
4. Publique a release seguindo os passos acima; na execução seguinte do
   workflow, a issue `api-drift` será comentada e fechada automaticamente.

## Build local

O OpenTUI carrega um pacote nativo por plataforma. `bun run build` marca
como externos os que não estão instalados, então funciona depois de um
`bun install` comum. O build cruzado precisa dos pacotes de todos os alvos,
instalados a partir do lockfile.

```bash
bun run build          # dist/<bin> para a plataforma atual
bun install --frozen-lockfile --os="*" --cpu="*" --libc="*"  # pacotes nativos de todos os alvos
bun run build:all      # dist/<bin>-<platform> para todas
./dist/<bin> --version
```
