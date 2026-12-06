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
- Processo de interface sem acesso direto ao Node.js; preload expõe somente informações da aplicação.

Ainda não implementado: criação de projetos/notas, leitura de arquivos, chat, conexões
com provedores, armazenamento de chaves, agentes com ferramentas ou execução de automações.
Nenhum dado é enviado a um modelo nesta etapa. A preferência de IA não configura uma conexão.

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

O teste abre o Electron real com um diretório temporário isolado. Confere o isolamento
do renderer, navegação, central de comandos e persistência da preferência após recarga.
A captura inicial fica em `artifacts/nexus-etapa-1.png`. Não usa contas nem provedores de IA.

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
