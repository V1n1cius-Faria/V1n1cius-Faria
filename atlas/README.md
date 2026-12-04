# Atlas — gestão de projetos e tarefas

Sistema de gestão de projetos e tarefas que junta o que o **Redmine** e o **Jira** oferecem em uma só ferramenta, com uma interface mais direta.

Não precisa de instalação, servidor nem banco de dados. Basta abrir `index.html` no navegador. Os dados ficam salvos no próprio navegador (localStorage).

## O que tem

| Recurso | Inspirado em | Onde |
|---|---|---|
| Projetos com subprojetos e chave (ex.: `WEB-12`) | Redmine (projetos e subprojetos), Jira (chaves) | Administração |
| Tipos (Épico, História, Tarefa, Bug, Funcionalidade, Suporte) | Jira (issue types), Redmine (trackers) | Campo Tipo |
| Status, prioridade, responsável, rótulos | Ambos | Todas as visões |
| Subtarefas e tarefa pai (épicos) | Ambos | Detalhe da tarefa |
| Relações: bloqueia, relaciona-se com, duplica | Redmine (relations) | Detalhe da tarefa |
| Progresso (%), estimativa e pontos | Redmine (done ratio, estimativa), Jira (story points) | Detalhe da tarefa |
| Registro de tempo | Redmine (time tracking) | Detalhe da tarefa |
| Comentários em Markdown e histórico de alterações | Ambos | Detalhe da tarefa |
| Painel com KPIs, projetos e atividade recente | Jira (dashboards) | Painel |
| Lista com filtros, ordenação e exportação CSV | Redmine (issue list, CSV) | Lista |
| Board Kanban com arrastar e soltar | Jira | Board |
| Backlog, sprints (planejar, iniciar, concluir) | Jira (Scrum) | Backlog & Sprints |
| Gantt com datas das tarefas | Redmine (Gantt) | Gantt |
| Versões com progresso | Redmine (target version), Jira (releases) | Roadmap |
| Wiki em Markdown com pré-visualização | Redmine (wiki) | Wiki |
| Burndown da sprint, carga por pessoa | Jira (reports) | Relatórios |
| Busca rápida (Ctrl+K) e atalhos | Jira | Em qualquer tela |
| Backup e restauração em JSON | — | Administração |

## Atalhos

- `Ctrl+K` (ou `⌘K`): buscar tarefa por chave ou título
- `C`: criar nova tarefa
- `/`: filtrar na Lista (ou abrir a busca fora dela)
- `Esc`: fechar janelas

## Como usar

1. Abra `index.html` no navegador (Chrome, Edge, Firefox ou Safari).
2. Os dados de exemplo já vêm carregados. Em **Administração → Restaurar exemplo** você volta a eles a qualquer momento.
3. Crie seus projetos em **Administração** e comece pelo **+ Nova tarefa**.

## Limitações

- **Um usuário por navegador.** Não há login nem permissões por papel. O seletor no topo troca quem é "você" nos registros.
- **Dados locais.** Não há sincronização entre computadores nem colaboração em tempo real. Use **Exportar JSON** para levar os dados de um lugar para outro.
- Os status são fixos (Novo, Em andamento, Em revisão, Concluído, Cancelado) e qualquer transição é permitida.

Essas limitações são o próximo passo natural: um backend com banco de dados e autenticação permitiria várias pessoas usando o mesmo projeto.
