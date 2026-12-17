# NEXUS

[![Desktop NEXUS](https://github.com/Loadingzs/NEXUS/actions/workflows/desktop.yml/badge.svg)](https://github.com/Loadingzs/NEXUS/actions/workflows/desktop.yml)

Um ambiente desktop pessoal para reunir projetos, memória, agentes e rotinas.

## Etapa 1 — Foundation

Esta etapa entrega a estrutura Electron + React + TypeScript e a interface inicial.
O desenvolvimento será incremental; as telas vazias representam áreas futuras, sem
dados ou execuções simulados.

Funciona agora:

- Janela desktop com navegação por visão geral, projetos, memória, agentes, automações e preferências.
- Central de navegação com `Ctrl+K`, busca sem acentos, seleção por teclado e fechamento por `Esc`.
- Navegação lateral recolhível.
- Preferência persistente entre Ollama local, API externa e ambas as opções. Se o armazenamento não estiver disponível, a preferência funciona somente na sessão.
- Processo de interface sem acesso direto ao Node.js; preload expõe somente operações específicas.

Ainda não implementado na interface: leitura de arquivos, chat, conexões
com provedores, armazenamento de chaves, agentes com ferramentas ou execução de automações.
Nenhum dado é enviado a um modelo nesta etapa. A preferência de IA não configura uma conexão.

## Etapa 2 — Base de projetos locais

O processo desktop oferece `listProjects()`, `createProject({ name, description })`
e `updateProject(id, { name, description })`
no bridge `window.nexus`. Retornam `{ ok: true, value }` ou
`{ ok: false, error: { code, message } }`. A tela **Projetos** está conectada a essa API:
use **Novo projeto**, informe nome e descrição opcional e selecione **Criar projeto**.
A listagem mostra os dados salvos neste dispositivo, inclusive após reiniciar o NEXUS.

O formulário só fecha após a gravação confirmada. Erros preservam o preenchimento;
envios repetidos enquanto a gravação está em andamento não criam cópias. Se a listagem
não puder ser carregada, a tela mostra o erro e **Tentar novamente**, sem fingir que
o catálogo está vazio.

Cada cartão mostra uma prévia de até três linhas da descrição. **Ver detalhes** abre
a descrição completa, preservando quebras de linha, e as datas de criação e atualização.
A janela pode ser fechada por `Esc`, pelos botões ou pelo fundo,
e devolve o foco ao botão que a abriu. Abrir detalhes não altera os dados salvos.
Use **Editar projeto** nos detalhes para alterar nome e descrição. **Salvar alterações**
atualiza os detalhes e o cartão somente após confirmação do desktop. **Cancelar** descarta
o preenchimento sem alterar o arquivo. Falhas mantêm os campos para tentar novamente.
Durante a gravação, os campos e o fechamento ficam bloqueados para evitar envios ou
fechamentos acidentais. O ID e a data de criação permanecem; a data de atualização só
muda ao salvar uma alteração real. Salvar os mesmos valores não regrava o arquivo.

Nome obrigatório de até 80 caracteres; descrição opcional de até 2000. IDs e datas são
gerados no desktop. Na edição, a interface informa o ID existente; somente nome e
descrição são aceitos como novos valores, sem caminhos ou metadados adicionais. O arquivo
`projects.json`, com esquema versionado, fica no diretório de dados do aplicativo
(`app.getPath('userData')`), separado do repositório. Não há envio à nuvem.

Gravações são serializadas e substituem o arquivo por meio de um temporário no mesmo
diretório. Falhas e dados inválidos retornam erro sem descartar o arquivo anterior.
Há limite de 1000 projetos e 5 MiB. Uma única instância do aplicativo protege contra
duas sessões escrevendo nesse arquivo ao mesmo tempo. Não há sincronização entre PCs
nem recuperação automática de um arquivo editado ou corrompido externamente.

## Etapa 3 — Notas por projeto (em andamento)

Em **Projetos → Ver detalhes → Notas do projeto**, use **Nova nota**, preencha título
e conteúdo e selecione **Salvar nota**. A nota aparece após confirmação da gravação;
clique no título para expandir o texto completo. As notas ficam separadas por projeto
e continuam disponíveis após reiniciar o NEXUS. HTML e Markdown são mostrados como
texto simples, sem execução ou renderização de marcação.

Expanda uma nota e selecione **Editar nota** para alterar seu título e conteúdo.
O formulário abre preenchido; **Salvar alterações da nota** confirma os novos valores
somente após a gravação. **Cancelar nota** descarta as alterações e devolve o foco ao
botão de edição. Erros preservam o texto para uma nova tentativa. Há um único formulário
de nota por vez, com os campos e o fechamento bloqueados durante a gravação.

Use **Buscar notas neste projeto** para filtrar títulos e conteúdos já carregados.
A busca ignora maiúsculas e acentos; palavras separadas por espaços precisam aparecer
na mesma nota, em qualquer ordem, inclusive entre título e conteúdo. Símbolos são
tratados como texto literal. O contador indica quantas notas correspondem à busca;
**Limpar busca** restaura a lista e devolve o foco ao campo.

A pesquisa fica restrita ao projeto aberto e não modifica os arquivos. Enquanto um
formulário de nota estiver aberto, o filtro fica bloqueado para preservar o rascunho.
Cancelar mantém a busca; salvar limpa o filtro para mostrar a nota confirmada.
O filtro também é descartado ao sair da área de notas. A tela **Memória** oferece
busca entre projetos, com filtros próprios.

O título aceita até 120 caracteres e o conteúdo até 20000; ambos são obrigatórios.
Cancelar ou fechar antes de salvar descarta o rascunho. Durante a gravação, o formulário
e o fechamento são bloqueados; falhas mantêm o preenchimento para tentar novamente.
Erros de leitura mostram **Tentar novamente**, sem apresentar um catálogo vazio.

O bridge oferece `listNotes(projectId)`, `createNote(projectId, { title, content })`
e `updateNote(projectId, noteId, { title, content })`,
com o mesmo formato de resultado da API de projetos. O desktop valida que o projeto
existe e gera ID e data. As notas usam `notes.json`, esquema versão 1, no diretório
de dados do aplicativo, com gravação serializada por arquivo temporário. Há limite
de 2000 notas no total e 10 MiB; arquivos inválidos são preservados. O arquivo de
projetos não é modificado ao criar notas. Não há migração necessária dos projetos.

A edição aceita somente título e conteúdo, preservando ID, projeto e data de criação.
Não é possível editar uma nota informando outro projeto. Salvar os mesmos valores não
regrava o arquivo. O formato de notas versão 1 é preservado e notas existentes podem
ser editadas sem migração; esta versão ainda não registra uma data de alteração da nota.

Este recorte entrega criação, consulta, edição e busca dentro de cada projeto.
Nenhuma nota é enviada a provedores de IA.

### Memória: visão geral e dez melhorias prontas

A tela **Memória** reúne o catálogo local validado pelo desktop. O pacote antecipado
contém dez funções implementadas, disponíveis quando este PR for incorporado:

1. Visão geral com todas as notas e estados reais de carregamento, vazio e erro.
2. **Resumo por projeto**, com quantidade de notas, data da última criação e acesso às notas, inclusive em projetos vazios. Os totais se referem ao catálogo completo.
3. Busca global por título, conteúdo e nome do projeto, sem diferenciar caixa ou acentos e combinando palavras como texto literal.
4. Filtro por projeto, combinado com a busca.
5. Ordenação por mais recentes, mais antigas ou título A–Z, com desempate estável.
6. Período de criação: todos, últimos 7 dias ou últimos 30 dias, em janelas corridas a partir da última atualização. Datas futuras ficam fora dos períodos recentes.
7. Resultados em grupos de 20, com **Mostrar mais notas**, contagem e reinício da paginação ao mudar os filtros.
8. **Abrir nota** leva à nota exata, já expandida e focada; criação e edição atualizam o catálogo sem recarregar. O fechamento devolve o foco ao resultado ou à busca se ele saiu dos filtros.
9. **Ctrl+F** foca a busca da memória; **Esc** limpa o texto. **Limpar filtros** restaura projeto, ordenação e período. Os atalhos respeitam os diálogos abertos.
10. Busca, projeto, ordenação e período são lembrados entre navegações e reinícios, no armazenamento local do aplicativo. Valores inválidos são recuperados; se a gravação estiver indisponível, a tela informa que as preferências valem só na sessão.

**Atualizar memória** relê os arquivos locais. Erros de leitura ocultam os resultados
anteriores e oferecem uma nova tentativa, sem apresentar zeros como sucesso.
Projetos inexistentes são removidos do filtro salvo; notas órfãs são preservadas no
arquivo e não são mostradas no catálogo. Os rascunhos continuam sendo descartados ao
cancelar ou fechar antes de salvar. A preferência de busca salva contém o texto
pesquisado, mas não copia o conteúdo das notas para outro arquivo.

O bridge `getMemory()` retorna o mesmo formato de resultado das outras operações,
com `{ projects, notes }` no valor. É uma leitura restrita, sem caminhos nem argumentos;
usa os limites e validações existentes, e não grava os arquivos. `projects.json` e
`notes.json` permanecem na versão 1, sem migração. Não há busca semântica ou IA conectada.

## Executar

Com Node.js 26, também utilizado no CI:

```powershell
npm ci
npm run dev
```

Para abrir a versão compilada:

```powershell
npm run build
npm start
```

`npm run dev` inicia o servidor local em `127.0.0.1:5173` e a janela Electron.
Ao fechar a janela, o processo de desenvolvimento encerra o servidor que iniciou.

## Verificar

```powershell
npm run test:desktop
```

O comando executa os testes de persistência, o build e os testes com Electron real,
usando diretórios temporários isolados. Confere o isolamento do renderer, navegação,
central de comandos, preferência após recarga e projetos após reinício completo.
Os cenários de interface também verificam criação, nome vazio, preservação do formulário
em falha real de I/O, recuperação da listagem e apresentação de HTML como texto.
Também verificam seleção dos detalhes, descrição completa, datas, navegação por teclado,
fechamento e restauração de foco, sem modificar o arquivo de projetos.
O fluxo de edição verifica preenchimento inicial, cancelamento, falha real de I/O com
nova tentativa, atualização dos detalhes e cartão, identidade e criação preservadas
e persistência após reinício. O bridge também rejeita edição por origem não autorizada.
Os testes de unidade cobrem entradas inválidas, concorrência, falhas de escrita e
preservação de dados corrompidos. Para executar só essa parte, use `npm run test:unit`.
As notas também são verificadas por projeto, após reinício, com cancelamento, limites,
envio repetido, conteúdo tratado como texto, falhas de leitura e gravação e nova tentativa.
O IPC de notas rejeita origem não autorizada; os testes usam somente dados fictícios.
Os testes de edição também verificam identidade e criação preservadas, rejeição de
outro projeto, cancelamento, arquivo sem alterações, gravações concorrentes, escrita
parcial, falha de substituição e recuperação do formulário após falha real de I/O.
O cenário de busca verifica acentos compostos e decompostos, caixa, palavras entre
título e conteúdo, símbolos literais, nenhum resultado, limpeza e foco, isolamento entre
projetos, arquivos preservados e atualização da busca após criar e editar notas.
As capturas ficam em `artifacts/nexus-etapa-1.png`, `artifacts/nexus-projetos.png`
e `artifacts/nexus-detalhes.png`; o formulário de edição fica em `artifacts/nexus-edicao.png`.
As notas ficam em `artifacts/nexus-notas.png` e `artifacts/nexus-notas-formulario.png`.
A edição de notas fica em `artifacts/nexus-notas-edicao.png`.
A busca nas notas fica em `artifacts/nexus-notas-busca.png`.
A visão geral fica em `artifacts/nexus-memoria.png`. Os testes de memória verificam
as dez funções, erros e recuperação, preferências inválidas/indisponíveis, arquivos
preservados, acesso ao resultado exato e atualização após editar/criar. A nova operação
IPC também é verificada contra origem não autorizada. Todos usam dados fictícios.
Não usa contas nem provedores de IA.

## Estrutura

```text
electron/       Processo desktop e preload mínimo
src/            Interface React e estilos
scripts/        Inicialização do desenvolvimento
tests/          Verificação do desktop real
```

## Próximas etapas propostas

2. Espaços de trabalho: criar, editar e persistir projetos localmente.
3. Memória: notas vinculadas aos projetos e busca local.
4. IA: Ollama e API externa, com contexto escolhido explicitamente e chaves protegidas no desktop.
5. Comandos e rotinas: ações locais explícitas, histórico e cancelamento.

Cada etapa deve funcionar e ser validada antes de ampliar o escopo. A aplicação é um
ambiente pessoal sobre o Windows, sem substituir o sistema operacional.

O escopo e os critérios das próximas entregas ficam em [docs/ROADMAP.md](docs/ROADMAP.md).
As orientações de desenvolvimento estão em [AGENTS.md](AGENTS.md). As melhorias diárias
devem ser pequenas, testadas e propostas em PRs, sem merge automático.

Referências de arquitetura: [segurança do Electron](https://www.electronjs.org/docs/latest/tutorial/security),
[Ollama Chat](https://docs.ollama.com/api/chat).
