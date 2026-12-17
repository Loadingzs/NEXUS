# Dez entregas prontas, uma publicação por dia

As dez versões cumulativas estão preparadas na branch
`codex/entregas-preparadas-10-dias`. O manifesto
[nexus-release-plan.json](../.github/nexus-release-plan.json) fixa o SHA de cada
commit. A branch inteira não deve ser mesclada, pois isso anteciparia todas as funções.

| Data, às 09:00 de Brasília | Entrega |
| --- | --- |
| 17/12/2026 | Visão geral real da memória |
| 18/12/2026 | Resumo por projeto |
| 19/12/2026 | Busca global nas notas |
| 20/12/2026 | Filtro por projeto |
| 21/12/2026 | Ordenação das notas |
| 22/12/2026 | Período de criação |
| 23/12/2026 | Paginação dos resultados |
| 24/12/2026 | Abertura e edição da nota exata |
| 25/12/2026 | Atalhos e limpeza dos filtros |
| 26/12/2026 | Preferências persistentes |

O usuário autorizou explicitamente a incorporação automática na `main` dessas dez
entregas, somente se os testes passarem. Essa autorização substitui a regra anterior
de não fazer merge automático apenas para os commits e datas deste ciclo.

O workflow **Publicar entrega diária do NEXUS** é ativado na branch padrão. Em cada
execução ele verifica a data em `America/Sao_Paulo`, valida a ordem, aplica somente
o diff do commit previsto, instala as dependências e executa `npm run test:desktop`.
Depois dos testes ele confere novamente o candidato e a `main` remota, registra a
entrega e faz um push normal, sem force ou bypass de proteções. Não há dez entregas
publicadas hoje: hoje é ativado apenas o publicador.

O registro [nexus-release-state.json](../.github/nexus-release-state.json) avança no
mesmo commit que publica a melhoria. Repetir uma execução não duplica a entrega.
Falhas de testes, conflitos, mudanças concorrentes ou entregas anteriores pendentes
bloqueiam a publicação. Nenhum dia é pulado nem acumulado automaticamente. Uma falha
exige correção e uma nova execução no dia correspondente. **Run workflow** inicia por
padrão uma verificação sem publicação; desmarque **Somente verificar** para tentar
novamente a entrega do dia após corrigir a falha. O disparo manual não permite
escolher outra data nem publicar antes das 09:00 ou fora da janela. Atrasos de agendamento do GitHub podem
alterar o horário real. Se o dia anterior não foi publicado, os seguintes ficam parados.

Ao completar as dez entregas, o workflow desativa o próprio agendamento. Mesmo se essa
desativação falhar, o código não publica nada fora de 17–26/12/2026. O cron é expresso
em UTC e a validação inclui o ano, impedindo uma repetição no próximo dezembro.

O publicador usa somente o `GITHUB_TOKEN` temporário fornecido pelo GitHub Actions,
com permissão de conteúdo para publicar e de Actions para desativar seu próprio
workflow ao terminar. Não utiliza chave de IA, token pessoal salvo ou chamadas ao
Codex. O push com esse token não dispara uma segunda execução automática do CI; por
isso o teste completo ocorre antes do push dentro do próprio workflow de publicação.
O histórico de cada execução fica em **Actions**. Os limites e permissões do GitHub
Actions continuam se aplicando; a rotina antiga do Codex fica pausada para evitar
contribuições paralelas durante este ciclo.

Os testes do publicador usam apenas repositórios Git locais temporários. Verificam
data, sequência, idempotência, candidato alterado e avanço concorrente da `main`.
Nenhum teste publica código no GitHub ou acessa os dados pessoais do aplicativo.

Referências: [agendamentos do GitHub Actions](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)
e [comportamento do GITHUB_TOKEN](https://docs.github.com/en/actions/concepts/security/github_token).
