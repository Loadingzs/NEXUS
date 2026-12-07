# Evolução incremental do NEXUS

## Etapa 1 — Foundation: concluída

- Janela Electron com renderer isolado e preload mínimo.
- Interface inicial e navegação entre as áreas.
- Central de comandos de navegação com Ctrl+K.
- Preferência persistente de IA local, API externa ou ambas.
- Build e teste com o Electron real.

## Etapa 2 — Projetos locais: em andamento

Primeiro recorte: persistência local versionada e operações IPC restritas de criação
e listagem. Validação de campos, gravação serializada por arquivo temporário, preservação
de dados inválidos e testes de reinício no Electron real. Ainda não há criação pela tela.

Próximo recorte: conectar um formulário de criação e a listagem à API já preparada,
exibindo erros de validação ou armazenamento. Edição e detalhes vêm depois.

Entregar um primeiro fluxo completo: criar um projeto, listar e abrir seus detalhes,
editar nome/descrição e confirmar que os dados continuam após reiniciar o aplicativo.

Começar pela persistência local e por operações IPC validadas. Depois conectar a tela
à criação e edição. Testar também entrada inválida, falha de gravação e recarga.
Não ler pastas pessoais ou iniciar integrações de IA nesta etapa.

## Etapa 3 — Memória

Notas vinculadas a projetos, edição, persistência e busca textual local. Contexto
visível para o usuário; ainda sem envio automático para modelos.

## Etapa 4 — IA local e por API

Configuração explícita de Ollama e de um provedor compatível por API; teste de conexão,
chat, cancelamento e histórico por projeto. Proteger chaves no processo desktop e
permitir escolher as notas enviadas como contexto. Testes sem chamadas pagas.

## Etapa 5 — Comandos e rotinas

Adicionar ações locais delimitadas e rotinas acionadas explicitamente, com histórico,
erros visíveis e cancelamento. Agendamento e agentes com ferramentas exigem um escopo
próprio posterior; não são consequência automática da conexão com um modelo.

## Regra para as entregas diárias

Uma execução avança um recorte pequeno da etapa atual. Um PR pode receber mais de uma
melhoria diária enquanto permanece em revisão, desde que continue focado na mesma
entrega. Não abrir etapas dependentes em paralelo nem considerar um PR como mesclado.
Se não houver avanço útil sem decisão do usuário, relatar a pendência com clareza.
