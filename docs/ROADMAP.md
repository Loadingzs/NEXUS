# Evolução incremental do NEXUS

## Etapa 1 — Foundation: concluída

- Janela Electron com renderer isolado e preload mínimo.
- Interface inicial e navegação entre as áreas.
- Central de comandos de navegação com Ctrl+K.
- Preferência persistente de IA local, API externa ou ambas.
- Build e teste com o Electron real.

## Etapa 2 — Projetos locais: concluída

Primeiro recorte: persistência local versionada e operações IPC restritas de criação
e listagem. Validação de campos, gravação serializada por arquivo temporário, preservação
de dados inválidos e testes de reinício no Electron real.

Segundo recorte: formulário de criação e listagem conectados à API, com estados de
carregamento, vazio e erro. Preservação do preenchimento após falha, bloqueio de envio
duplicado e testes do fluxo pela interface, incluindo reinício completo.

Terceiro recorte: detalhes individuais somente leitura, com descrição completa e datas,
fechamento acessível e foco devolvido ao cartão de origem. Os cartões mantêm uma prévia
curta da descrição para facilitar a leitura da listagem.

Quarto recorte: edição de nome e descrição pelos detalhes, com formulário preenchido,
cancelamento e nova tentativa após falha. Preserva ID e criação; a interface só confirma
os novos dados após gravar. Salvar sem alterações preserva também a data de atualização.
Testes cobrem validação, gravações serializadas, falha sem perda e reinício completo.
Os quatro recortes foram incorporados até o PR #3. O fluxo de criação, listagem,
detalhes e edição está validado, inclusive após reinício completo.

Entregar um primeiro fluxo completo: criar um projeto, listar e abrir seus detalhes,
editar nome/descrição e confirmar que os dados continuam após reiniciar o aplicativo.

Começar pela persistência local e por operações IPC validadas. Depois conectar a tela
à criação e edição. Testar também entrada inválida, falha de gravação e recarga.
Não ler pastas pessoais ou iniciar integrações de IA nesta etapa.

## Etapa 3 — Memória: em andamento

Notas vinculadas a projetos, edição, persistência e busca textual local. Contexto
visível para o usuário; ainda sem envio automático para modelos.

Primeiro recorte: criar e consultar notas nos detalhes de cada projeto. Persistência
local em arquivo versionado separado, validação de projeto e campos, gravação atômica
serializada e IPC restrito. A interface preserva os campos após falha e diferencia
carregamento, catálogo vazio e erro. Testes cobrem isolamento entre projetos, reinício,
cancelamento e falhas de I/O. Primeiro recorte incorporado no PR #4.

Segundo recorte: edição de título e conteúdo da nota pelo formulário preenchido.
Preserva ID, vínculo ao projeto e criação, mantém os campos após falha e só confirma
os novos valores após gravar. Salvar sem alterações não regrava o arquivo. Testes
cobrem cancelamento, foco, entradas inválidas, rejeição de outro projeto, falhas de
escrita e persistência após reinício. Segundo recorte incorporado no PR #5.

Terceiro recorte: busca textual nas notas do projeto aberto, em título e conteúdo,
sem diferenciar caixa ou acentos. Combina palavras, mostra contagem e nenhum resultado,
permite limpar o filtro e preserva formulários de criação/edição. A busca usa somente
as notas já carregadas, sem alterar o armazenamento ou ampliar o IPC. Testes cobrem
normalização, isolamento por projeto e atualização após salvar. Terceiro recorte
incorporado no PR #6.

Quarto recorte: pacote de dez melhorias antecipadas a pedido do usuário. Visão geral
real da memória; resumo por projeto; busca global; filtro por projeto; ordenação;
período de criação; paginação; abertura da nota exata com edição/criação integradas;
atalhos de busca; e preferências persistentes com recuperação. A relação de funções
e seus limites está no README. O catálogo é lido por uma operação IPC restrita, e os
arquivos versão 1 são preservados. Testes incluem o Electron real e dados fictícios.
Este pacote continua em revisão até o merge; não representa dez dias de execução
agendada nem considera futuras integrações de IA prontas.

Após a incorporação e revisão do fluxo de memória, a próxima entrega proposta é o
primeiro recorte de configuração de provedores da Etapa 4. Sem leitura automática de
pastas, chamadas pagas ou envio automático das notas.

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
