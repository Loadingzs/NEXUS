# Desenvolvimento do NEXUS

NEXUS é um aplicativo desktop pessoal para Windows, com Electron, React e TypeScript.
O usuário escolheu desenvolvimento incremental: uma entrega pequena e funcional por vez.
Ele quer suporte futuro a Ollama local e a API externa.

## Fonte do escopo

Leia `README.md` e `docs/ROADMAP.md` antes de começar. Consulte os PRs abertos e o estado
real do código; não considere uma etapa incorporada enquanto ela existir apenas em PR.
Instruções explícitas do usuário têm precedência sobre este arquivo.

## Fluxo de trabalho

Exceção explícita autorizada pelo usuário: as dez entregas fixadas em
`.github/nexus-release-plan.json` serão incorporadas automaticamente na `main`, uma
por dia entre 17 e 26/12/2026, após testes aprovados, pelo workflow de publicação.
Não mescle a branch preparada inteira nem crie trabalho paralelo ao ciclo. O restante
do projeto continua seguindo as regras abaixo. A exceção não autoriza force push,
bypass de proteções, publicação sem testes ou integração antecipada de dias futuros.

- Escolha uma melhoria concreta dentro da etapa atual. Não implemente várias etapas numa execução.
- Trabalhe em branch própria. Se a mesma entrega já tiver PR aberto, continue a branch existente.
- Preserve alterações do usuário. Não force push, não faça merge automático e não publique aplicações.
- Se um PR já estiver pronto e aguardando revisão, só acrescente trabalho justificável; não produza atividade artificial.
- Descreva em português o resultado, a validação e as limitações. Atualize o roteiro quando houver evidência de avanço.
- Valide com `npm run test:desktop`, que também verifica TypeScript e build. Acrescente testes de comportamento quando a mudança precisar deles.

## Arquitetura e dados

- A interface não deve acessar Node.js ou filesystem diretamente. Mantenha sandbox e contextIsolation.
- Exponha no preload somente operações específicas, valide argumentos e remetente no processo principal.
- Dados persistentes ficam no diretório de dados do aplicativo, separados do repositório.
- Não publique chaves, tokens, arquivos pessoais, conversas reais ou dados de teste privados.
- Testes devem usar diretórios temporários e respostas simuladas, sem modelos pagos ou dados pessoais.
- Nenhum arquivo deve ser enviado automaticamente para IA. O contexto deve ser escolhido explicitamente.
- Não implemente execução arbitrária de shell, ações destrutivas ou automações ocultas como atalho de integração.
- Mostre estados reais. Não apresente placeholders como funções implementadas ou respostas simuladas como IA conectada.

## Limites desta versão

A Etapa 1 é a estrutura desktop e navegação. A Etapa 2 já tem criação e listagem
de projetos pela interface, conectadas ao IPC e à persistência local. Os detalhes
individuais podem ser consultados em uma janela com edição de nome e descrição,
confirmação de gravação e preservação de ID e criação. Considere o estado do PR antes
de tratar cada recorte como incorporado. A Etapa 3 tem um primeiro recorte de criação
e consulta de notas nos detalhes dos projetos, salvo localmente por IPC restrito.
A edição de título e conteúdo preserva identidade, projeto e criação; confirme o merge
do recorte antes de tratá-lo como incorporado. A busca de notas filtra título e conteúdo
dentro do projeto aberto, usando apenas os dados já carregados. Consulte o PR desse
recorte antes de considerá-lo incorporado. Visão geral de memória, chat e automações
ainda não existem. Consulte os PRs pendentes.
A preferência de provedor salva no navegador não representa uma conexão configurada.
Evolua isso na sequência do roteiro, considerando também os PRs pendentes.
