# Atlas — gestão de projetos e tarefas

Sistema de gestão de projetos e tarefas que junta o que o **Redmine** e o **Jira** oferecem em uma só ferramenta, com uma interface mais direta.

Não precisa de instalação, servidor nem banco de dados. Basta abrir `index.html` no navegador. Os dados ficam salvos no próprio navegador (localStorage).

## O que tem

| Recurso | Inspirado em | Onde |
|---|---|---|
| Projetos com subprojetos e chave (ex.: `WEB-12`) | Redmine (projetos e subprojetos), Jira (chaves) | Administração |
| Campos personalizados por projeto: texto, número, data e lista | Redmine e Jira (campos personalizados) | Administração; detalhe e criação de tarefa; Lista e CSV |
| Tipos (Épico, História, Tarefa, Bug, Funcionalidade, Suporte) | Jira (tipos de tarefa), Redmine (trackers) | Campo Tipo |
| Status, prioridade, responsável, rótulos | Ambos | Lista, Quadro, detalhe da tarefa e Painel |
| Subtarefas e tarefa pai (épicos) | Ambos | Detalhe da tarefa |
| Relações: bloqueia, relaciona-se com, duplica | Redmine (relações) | Detalhe da tarefa |
| Progresso (%), estimativa e pontos | Redmine (% concluído, estimativa), Jira (story points) | Detalhe da tarefa |
| Registro de tempo | Redmine (registro de tempo) | Detalhe da tarefa |
| Comentários em Markdown e histórico de alterações | Ambos | Detalhe da tarefa |
| Mover tarefa para outro projeto (pede confirmação) e clonar | Redmine (copiar e mover) | Detalhe da tarefa |
| Painel com KPIs, projetos e atividade recente | Jira (dashboards) | Painel |
| Lista com filtros, ordenação, paginação e ações em lote | Redmine (lista de tarefas, edição em lote) | Lista |
| Busca com `campo:valor`, incluindo campos personalizados | Jira (JQL, versão simples) | Lista |
| Filtros salvos | Redmine (consultas salvas), Jira (filtros salvos) | Lista e barra lateral |
| Board Kanban com arrastar e soltar | Jira | Quadro |
| Backlog e sprints (planejar, iniciar, concluir) | Jira (Scrum) | Backlog e sprints |
| Gantt com datas das tarefas | Redmine (Gantt) | Gantt |
| Versões com progresso | Redmine (versão alvo), Jira (releases) | Roadmap |
| Wiki em Markdown com pré-visualização | Redmine (wiki) | Wiki |
| Calendário mensal com prazos e início e fim de sprints | Redmine (calendário) | Calendário |
| Burndown, velocidade por sprint e carga por pessoa | Jira (relatórios) | Relatórios |
| Exportação em CSV (tarefas e tempo) e JSON | Redmine (CSV) | Lista, Relatórios e Administração |
| Backup e restauração em JSON, com validação | — | Administração |
| Busca rápida (Ctrl+K) e atalhos | Jira | Em qualquer tela |
| Desfazer e refazer (Ctrl+Z e Ctrl+Shift+Z, até 25 passos) | — | Em qualquer tela |
| Tema claro e escuro (segue o sistema; o botão do cabeçalho troca) | — | Cabeçalho |

## Atalhos

- `Ctrl+K` (ou `⌘K`): buscar tarefa por chave ou título
- `C`: criar nova tarefa (fora de campos de digitação, como texto, número, data ou lista)
- `/`: buscar na Lista; nas outras telas, abre a busca rápida
- `C` e `/` podem ser desligados em **Administração → Atalhos de teclado**. A escolha fica salva neste navegador.
- `Ctrl+Z` (ou `⌘Z`): desfazer a última alteração, até 25 passos (fora de campos de digitação e sem janela aberta). O histórico é desta aba e some ao recarregar a página.
- `Ctrl+Shift+Z` ou `Ctrl+Y` (no Mac, `⌘⇧Z` ou `⌘Y`): refazer o que foi desfeito, até 25 passos. Uma alteração nova apaga o que estava para refazer.
- O aviso "Desfazer" fica na tela até você dispensá-lo (×) ou fazer outra alteração. Ele mostra o atalho do desfazer.
- `Esc`: fechar a janela aberta. Nas janelas de tarefa e de nova tarefa, se houver texto não enviado, pede confirmação antes de descartar.

## Busca na Lista

Palavras soltas procuram na chave, no título e nos rótulos (não na descrição). Use aspas para procurar uma frase inteira, como `"cliente alfa"`. Filtros `campo:valor` se combinam com elas:

| Filtro | Exemplos | Acha |
|---|---|---|
| `status:` | `status:andamento` | status que contém o texto, sem acento |
| `prio:` | `prio:alta` | prioridade |
| `tipo:` | `tipo:bug` | tipo |
| `resp:` | `resp:ana`, `resp:ninguem` | responsável, ou tarefas sem responsável |
| `label:` | `label:backend` | rótulo |
| `sprint:` | `sprint:backlog`, `sprint:"Sprint 3"` | sprint, ou tarefas fora de sprint |
| `is:` | `is:aberta`, `is:atrasada`, `is:minhas` | abertas, atrasadas ou atribuídas a você |
| campo personalizado | `ponto_de_contato:ana`, `data_entrega:04/12/2026`, `peso:12,345` | o valor do campo; veja as regras abaixo |

Exemplo: `status:andamento resp:ana is:atrasada`

Regras da busca por campo personalizado:

- O nome do campo vira a chave: sem acento, em minúsculas e com `_` no lugar dos espaços. A outra pontuação fica como está (`preco_(r$):12,5` para o campo *Preço (R$)*). Dois-pontos e aspas não podem fazer parte do nome. Use aspas quando o valor tiver espaço: `ponto_de_contato:"ana souza"`.
- Texto procura um trecho do valor.
- Número compara o valor exato, como a Lista mostra: `peso:12,345` acha 12,345, mas `peso:12,35` não acha. Aceita vírgula ou ponto.
- Data aceita `dd/mm/aaaa`, como aparece na tela, ou `aaaa-mm-dd`.
- Chave que não existe, como `segmnto:clientes`, ou valor que não existe em `is:`, como `is:concluida`, não é descartado: o trecho vira texto da busca, e a Lista avisa qual filtro é desconhecido. Endereços e horários, como `https://…` ou `10:30`, não geram esse aviso.

## Campos personalizados

Em **Administração → Campos personalizados**, escolha um projeto e crie campos de texto, número, data ou lista (na lista, informe as opções separadas por vírgula). Os campos aparecem na criação e no detalhe das tarefas do projeto. Na Lista, as colunas aparecem quando um projeto está selecionado no topo.

O nome pode ter letras, números e pontuação, exceto dois-pontos (:) e aspas ("), que a busca não consegue usar. Também não pode ser o de um filtro embutido (`tipo`, `status`, `prio`, `resp`, `label`, `sprint`, `is`), nem repetir o nome de outro campo do mesmo projeto na busca (`Ponto de contato` e `Ponto_de_contato` são o mesmo). O Atlas recusa esses nomes, na criação e na renomeação. Excluir um campo apaga os valores dele, e o `Ctrl+Z` desfaz.

## Exportar CSV

O CSV de tarefas (Lista) e o de tempo (Relatórios) usam ponto e vírgula como separador e têm BOM UTF-8, para o Excel reconhecer os acentos. Números de campos personalizados saem com vírgula decimal, sem arredondamento e sem notação científica (`12,345`, `0,0000001`). Horas e pontos saem com até duas casas decimais. Números como `-3` ou `12,5` saem como estão. Outros textos que começam com `=`, `+`, `-` ou `@` recebem um apóstrofo na frente, para a planilha não tratá-los como fórmula.

## Como usar

1. Abra `index.html` no navegador (Chrome, Edge, Firefox ou Safari).
2. Os dados de exemplo já vêm carregados. Para voltar a eles, use **Administração → Apagar tudo e carregar exemplo**. Isso substitui todos os dados atuais, então exporte um backup antes se precisar. O `Ctrl+Z` também desfaz.
3. Crie seus projetos em **Administração** e comece pelo **+ Nova tarefa**.
4. Se os dados salvos no navegador não puderem ser lidos, o Atlas guarda o texto original como cópia e avisa. Em **Administração → Cópias de dados ilegíveis**, use **Baixar cópia** para conferir ou corrigir o arquivo. Depois, **Importar JSON…** traz os dados de volta (isso substitui os atuais, e o `Ctrl+Z` desfaz), ou **Descartar cópia** apaga a cópia. Se o navegador estiver sem espaço, a cópia não pode ser guardada: nesse caso o Atlas não grava nada por cima dos dados, mostra **Baixar dados ilegíveis** e pede para liberar espaço e recarregar a página.

## Limitações

- **Um usuário por navegador.** Não há login nem permissões por papel. O seletor no topo troca quem é "você" nos registros.
- **Dados locais.** Não há sincronização entre computadores nem colaboração em tempo real. Use **Exportar JSON** para levar os dados de um lugar para outro.
- **Desfazer só vale nesta aba e nesta sessão.** Ao recarregar a página, o histórico é perdido. Se outra aba salvar alterações, o histórico desta aba também é apagado, para não desfazer o trabalho dela.
- **Duas abas editando ao mesmo tempo.** Não há fusão de alterações: se as duas abas gravarem quase ao mesmo tempo, vale a última gravação. Quando uma aba salva, a outra atualiza na hora.
- **Status fixos** (Novo, Em andamento, Em revisão, Concluído, Cancelado). Qualquer transição é permitida, e ainda não dá para configurar status ou fluxos por projeto.
- **Editar sprint:** o botão Editar do cartão muda nome e datas em qualquer estado, inclusive sprint concluída. Mudar as datas de uma sprint concluída também muda o burndown dela.
- **Campos personalizados só no próprio projeto.** Subprojetos não os herdam, e não há campos globais.
- **Busca livre não vê a descrição nem os campos personalizados.** Para eles, use `campo:valor`.
- **Ainda não tem:** ranking manual no backlog, observadores e anexos, JQL completo, página de resumo por sprint (o burndown e a velocidade já estão em Relatórios), e agrupamento ou colunas de quadro por campo personalizado.

Essas limitações são o próximo passo natural: um backend com banco de dados e autenticação permitiria várias pessoas usando o mesmo projeto.
