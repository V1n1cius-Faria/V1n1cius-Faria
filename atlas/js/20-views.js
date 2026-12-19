'use strict';
/* Atlas · 20 visões (parte 1): componentes, Painel, Lista, Quadro, Backlog e Gantt. */

/* ---------- Componentes ---------- */
function avatar(id) {
  const u = user(id);
  if (!u) return '<span class="avatar none" title="Sem responsável"><span aria-hidden="true">–</span><span class="sr">Sem responsável</span></span>';
  const gone = u.active ? '' : ' (removida)';
  return `<span class="avatar" style="background:${esc(u.color)}" title="${esc(u.name)}${gone}"><span aria-hidden="true">${esc(initials(u.name))}</span><span class="sr">${esc(u.name)}${gone}</span></span>`;
}
const statusPill = (s) => `<span class="pill st${slugIdx(s)}">${esc(s)}</span>`;
const prioTag = (p) => `<span class="prio p${prioIdx(p)}">${esc(p)}</span>`;
const issueLink = (i) => `<button type="button" class="link-btn" data-act="open" data-id="${esc(i.id)}">${esc(i.title)}</button>`;
function labelsHtml(labels) { return labels.map((l) => `<span class="label">${esc(l)}</span>`).join(''); }
function kpi(label, val, cls = '') {
  return `<div class="kpi ${cls}"><div class="kv">${val}</div><div class="kl">${label}</div></div>`;
}
/* Cor do projeto: a faixa e a chave usam --proj-1 a --proj-4, pela posição do projeto na lista (o projeto não tem campo de cor) */
function projStyle(projectId) {
  const idx = db.projects.findIndex((p) => p.id === projectId);
  return idx < 0 ? '' : ` style="--proj:var(--proj-${(idx % 4) + 1})"`;
}
function dueTag(i) {
  if (!i.due) return '';
  return `<span class="small ${isOverdue(i) ? 'late' : 'muted'}">${isOverdue(i) ? 'Atrasada: ' : ''}${fmtDate(i.due)}</span>`;
}
function rowIssue(i) {
  return `<div class="row-i"${projStyle(i.projectId)}>
      <span class="key">${esc(i.key)}</span>
      <span class="grow ellipsis">${issueLink(i)}</span>
      ${statusPill(i.status)}
      ${dueTag(i)}
      ${avatar(i.assigneeId)}
    </div>`;
}
/* Linha de sprint/backlog: escolha de sprint pelo teclado ou pelo mouse */
function rowMove(i) {
  const opts = db.sprints
    .filter((s) => s.projectId === i.projectId && (s.state !== 'closed' || s.id === i.sprintId))
    .map((s) => `<option value="${esc(s.id)}" ${s.id === i.sprintId ? 'selected' : ''}>${esc(s.name)}${s.state === 'closed' ? ' (concluída)' : ''}</option>`).join('');
  return `<div class="row-i drag" draggable="true" data-drag="${esc(i.id)}"${projStyle(i.projectId)}>
      <span class="key">${esc(i.key)}</span>
      <span class="grow ellipsis">${issueLink(i)}</span>
      ${i.points != null ? `<span class="pts">${fmtN(i.points)} pts</span>` : ''}
      ${statusPill(i.status)}
      <label class="sr" for="mv-${esc(i.id)}">Mover ${esc(i.key)} para sprint</label>
      <select class="mini" id="mv-${esc(i.id)}" data-move="${esc(i.id)}"><option value="">Backlog</option>${opts}</select>
    </div>`;
}
function cardIssue(i) {
  const pr = progressOf(i);
  return `<article class="card-i drag" draggable="true" data-drag="${esc(i.id)}"${projStyle(i.projectId)}>
      <div class="ci-top"><span class="key">${esc(i.key)}</span>${prioTag(i.priority)}</div>
      <div class="ci-title">${issueLink(i)}</div>
      ${i.labels.length ? `<div class="labels">${labelsHtml(i.labels)}</div>` : ''}
      <div class="ci-meta">
        ${i.points != null ? `<span class="pts">${fmtN(i.points)} pts</span>` : '<span></span>'}
        ${dueTag(i)}
        ${avatar(i.assigneeId)}
      </div>
      ${pr ? `<div class="bar sm" role="img" aria-label="Progresso ${pr}%"><span style="width:${pr}%"></span></div>` : ''}
    </article>`;
}
function activityHtml(list) {
  if (!list.length) return '<p class="muted">Nenhuma atividade ainda.</p>';
  return `<ul class="feed">${list.map((a) => {
    const i = issue(a.issueId);
    return `<li><span class="muted small">${timeAgo(a.at)} · ${esc(userName(a.userId))}</span>
      <div>${i ? `<span class="key">${esc(i.key)}</span> ` : ''}${esc(a.text)}</div></li>`;
  }).join('')}</ul>`;
}
function bars(rows) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return rows.map(([label, val, cls]) => `<div class="bar-row">
      <span class="bl">${esc(label)}</span>
      <div class="bar lg" role="img" aria-label="${esc(label)}: ${fmtN(val)}"><span class="${cls || ''}" style="width:${(val / max) * 100}%"></span></div>
      <span class="bv">${fmtN(val)}</span></div>`).join('');
}
const optHtml = (arr, cur, empty) =>
  (empty === null ? '' : `<option value="">${esc(empty)}</option>`) +
  arr.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(cur ?? '') ? 'selected' : ''}>${esc(l)}</option>`).join('');
function projectOptions(selected) {
  return flatProjects().map((p) => `<option value="${esc(p.id)}" ${p.id === selected ? 'selected' : ''}>${'— '.repeat(depth(p))}${esc(p.key)} · ${esc(p.name)}</option>`).join('');
}
function projectField() {
  if (ui.project === 'all') return `<label class="field"><span>Projeto</span><select name="projectId" required>${projectOptions(db.projects[0] && db.projects[0].id)}</select></label>`;
  return `<input type="hidden" name="projectId" value="${esc(ui.project)}">`;
}
const normText = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/* Número de campo personalizado com vírgula decimal e sem arredondar: é o mesmo texto que a busca compara */
/* Sem notação científica: 1e-7 vira 0,0000001, e 1e21 vira 1000000000000000000000 */
function plainNum(n) {
  const s = String(n);
  const m = /^(-?)(\d+)(?:\.(\d+))?e([+-]\d+)$/.exec(s);
  if (!m) return s;
  const digits = m[2] + (m[3] || '');
  const point = m[2].length + Number(m[4]);
  if (point <= 0) return `${m[1]}0.${'0'.repeat(-point)}${digits}`;
  if (point >= digits.length) return `${m[1]}${digits}${'0'.repeat(point - digits.length)}`;
  return `${m[1]}${digits.slice(0, point)}.${digits.slice(point)}`;
}
const cfNumText = (n) => plainNum(n).replace('.', ',');
/* Valor de campo personalizado para a tela: vazio se a tarefa não é do projeto do campo */
function cfValue(i, f) {
  if (!i || !i.custom || i.projectId !== f.projectId) return '';
  const v = i.custom[f.id];
  if (v == null || v === '') return '';
  if (f.type === 'number') return cfNumText(v);
  if (f.type === 'date') return fmtDate(v);
  return String(v);
}

/* ---------- Painel ---------- */
function viewPainel() {
  const is = scoped();
  const open = is.filter(isOpen);
  const mine = open.filter((i) => i.assigneeId === db.meId);
  const late = open.filter(isOverdue);
  const t = today();
  const soon = open.filter((i) => i.due && i.due >= t && i.due <= addDays(t, 7)).sort((a, b) => a.due.localeCompare(b.due));
  const weekAgo = addDays(t, -6);
  const hrs = db.time.filter((x) => x.date >= weekAgo && x.date <= t && inScope(issue(x.issueId)?.projectId)).reduce((a, x) => a + x.hours, 0);
  const acts = db.activity.filter((a) => inScope(a.projectId)).slice(0, 12);
  const projCards = visibleProjects().map((p) => {
    const pi = db.issues.filter((i) => i.projectId === p.id);
    const o = pi.filter(isOpen).length;
    const live = pi.filter((i) => i.status !== 'Cancelado' && !childrenOf(i.id).length);
    const pct = live.length ? Math.round(live.reduce((a, i) => a + i.done, 0) / live.length) : 0;
    return `<button type="button" class="proj-card" data-act="select-project" data-id="${esc(p.id)}"${projStyle(p.id)}>
      <span class="key">${esc(p.key)}</span><strong>${esc(p.name)}</strong>
      <span class="muted small">${plural(o, 'tarefa aberta', 'tarefas abertas')} de ${pi.length}</span>
      <span class="bar" role="img" aria-label="${pct}% concluído"><span style="width:${pct}%"></span></span></button>`;
  }).join('');
  const minhas = mine.slice(0, 8);
  return `
    <div class="page-title"><h1>Painel</h1>
      <span class="muted">${ui.project === 'all' ? 'Todos os projetos' : 'Projeto: ' + esc(proj(ui.project)?.name)}</span></div>
    <div class="kpis">
      ${kpi('Abertas', open.length)}
      ${kpi('Minhas abertas', mine.length)}
      ${kpi('Atrasadas', late.length, late.length ? 'danger' : '')}
      ${kpi('Horas (7 dias)', fmtH(hrs))}
    </div>
    <h2 class="sec">Projetos</h2>
    <div class="proj-grid">${projCards || emptyState('Nenhum projeto ainda. Crie um em Administração.')}</div>
    <div class="grid2" style="margin-top:14px">
      <section class="card" aria-labelledby="h-soon"><h3 id="h-soon">Vencendo nos próximos 7 dias</h3>
        ${soon.length ? `<div class="rows">${soon.map(rowIssue).join('')}</div>` : '<p class="muted">Nada vencendo nos próximos 7 dias.</p>'}</section>
      <section class="card" aria-labelledby="h-mine"><h3 id="h-mine">Minhas tarefas abertas</h3>
        ${minhas.length ? `<div class="rows">${minhas.map(rowIssue).join('')}</div>` : '<p class="muted">Nenhuma tarefa aberta atribuída a você.</p>'}</section>
    </div>
    <section class="card" aria-labelledby="h-act"><h3 id="h-act">Atividade recente</h3>${activityHtml(acts)}</section>`;
}

/* ---------- Lista: busca com sintaxe campo:valor, seleção múltipla e paginação ---------- */
const QUERY_KEYS = ['status', 'prio', 'tipo', 'resp', 'label', 'sprint', 'is'];
/* Campo personalizado na busca: nome sem acento, com _ no lugar dos espaços (ex.: ponto_de_contato:ana) */
const cfKey = (f) => normText(f.name).replace(/\s+/g, '_');
/* Chave: qualquer trecho sem espaço nem dois-pontos. Assim, nomes com pontuação (ex.: Preço (R$)) também funcionam na busca */
/* Um trecho da busca: campo:valor, campo:"valor com espaço", "frase" ou palavra. É lido da esquerda para a direita,
   então uma frase entre aspas nunca vira filtro, mesmo que tenha dois-pontos. */
const QUERY_TOKEN_RE = /([^\s:"]+):"([^"]*)"|([^\s:"]+):([^\s"]*)|"([^"]*)"|(\S+)/gu;
/* Só chave com cara de filtro (letras, sem começar por número, e não é endereço como https://) avisa que o filtro é desconhecido */
const looksLikeFilter = (k, v) => /^[\p{L}_][\p{L}\p{N}_]*$/u.test(k) && !v.startsWith('//');
/* Ex.: "status:andamento resp:ana is:atrasada segmento:clientes \"cliente alfa\" login" */
function parseQuery(raw) {
  const filters = []; const unknown = []; const citar = []; const words = [];
  for (const [, k1, v1, k2, v2, phrase, bare] of String(raw || '').matchAll(QUERY_TOKEN_RE)) {
    if (phrase !== undefined) { // frase entre aspas: conta como uma palavra só, com os espaços
      const p = normText(phrase.replace(/\s+/g, ' ').trim());
      if (p) words.push(p);
      continue;
    }
    if (bare !== undefined) { // palavra solta; aspas sobrando (frase ainda sendo digitada) não contam
      const w = normText(bare.replace(/"/g, ''));
      if (w) words.push(w);
      continue;
    }
    const k = k1 ?? k2;
    const v = (v1 ?? v2 ?? '').replace(/"/g, '').trim();
    if (!v) continue; // campo: sem valor ainda (digitando): não filtra e não vira texto
    const key = normText(k); const val = normText(v);
    const known = QUERY_KEYS.includes(key) || db.fields.some((f) => cfKey(f) === key);
    const isValue = key !== 'is' || ['aberta', 'atrasad', 'minh'].some((p) => val.startsWith(p));
    if (known && isValue) { filters.push([key, val]); continue; }
    // chave ou valor de is: que não existe: o trecho continua valendo como texto da busca
    words.push(normText(`${k}:${v}`));
    // citar é o que o aviso mostra: a chave quando ela não existe (segmnto) e o trecho inteiro quando só o valor não existe (is:concluida)
    if (looksLikeFilter(k, v)) { unknown.push(`${k}:${v}`); citar.push(known ? `${k}:${v}` : k); }
  }
  return { filters, words, unknown, citar };
}
/* Data digitada como aparece na tela (dd/mm/aaaa) vira aaaa-mm-dd, que é como a data fica guardada */
const brToIso = (s) => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : s; };
/* Filtro por campo personalizado: a tarefa precisa ser do projeto do campo e o valor precisa conter o texto.
   Número compara o valor exato (o mesmo que a Lista mostra); data aceita dd/mm/aaaa ou aaaa-mm-dd. */
function cfMatch(i, key, v) {
  const fl = fieldsOf(i.projectId).find((f) => cfKey(f) === key);
  const cur = fl && i.custom ? i.custom[fl.id] : undefined;
  if (cur == null || cur === '') return false;
  if (fl.type === 'number') { const n = Number(v.replace(',', '.')); return Number.isFinite(n) && Number(cur) === n; }
  if (fl.type === 'date') return String(cur).includes(brToIso(v));
  return normText(String(cur)).includes(v);
}
/* Nome de sprint casa o trecho em qualquer parte, menos quando ele cortaria um número: "sprint 1" não acha "Sprint 10",
   mas "sprint2" continua achando "2" e "sprint" */
function casaNomeSprint(texto, trecho) {
  if (!trecho) return true;
  const digito = (c) => /\d/.test(c);
  const comecaComDigito = digito(trecho.charAt(0));
  const terminaComDigito = digito(trecho.charAt(trecho.length - 1));
  for (let at = texto.indexOf(trecho); at !== -1; at = texto.indexOf(trecho, at + 1)) {
    const cortaAntes = comecaComDigito && digito(texto.charAt(at - 1));
    const cortaDepois = terminaComDigito && digito(texto.charAt(at + trecho.length));
    if (!cortaAntes && !cortaDepois) return true;
  }
  return false;
}
function matchQuery(i, filters) {
  return filters.every(([k, v]) => {
    switch (k) {
      case 'status': return normText(i.status).includes(v);
      case 'prio': return normText(i.priority).includes(v);
      case 'tipo': return normText(i.type).includes(v);
      case 'resp': return normText(userName(i.assigneeId)).includes(v) || (v === 'ninguem' && !i.assigneeId);
      case 'label': return i.labels.some((l) => normText(l).includes(v));
      case 'sprint': return casaNomeSprint(normText(sprint(i.sprintId)?.name || ''), v) || (v === 'backlog' && !i.sprintId);
      case 'is':
        if (v.startsWith('aberta')) return isOpen(i);
        if (v.startsWith('atrasad')) return isOverdue(i);
        if (v.startsWith('minh')) return i.assigneeId === db.meId;
        return true;
      default: return cfMatch(i, k, v);
    }
  });
}
function filteredIssues() {
  const { filters, words } = parseQuery(ui.q);
  return scoped().filter((i) => {
    if (words.length && !words.every((w) => normText(`${i.key} ${i.title} ${i.labels.join(' ')}`).replace(/\s+/g, ' ').includes(w))) return false;
    if (filters.length && !matchQuery(i, filters)) return false;
    return (!ui.fStatus || i.status === ui.fStatus) &&
      (!ui.fPrio || i.priority === ui.fPrio) &&
      (!ui.fType || i.type === ui.fType) &&
      (!ui.fAssignee || (ui.fAssignee === 'none' ? !i.assigneeId : i.assigneeId === ui.fAssignee)) &&
      (!ui.fSprint || (ui.fSprint === 'none' ? !i.sprintId : i.sprintId === ui.fSprint));
  });
}
const SORTERS = {
  number: (a, b) => (a.projectId === b.projectId ? a.number - b.number : a.key.localeCompare(b.key)),
  title: (a, b) => a.title.localeCompare(b.title, 'pt'),
  type: (a, b) => a.type.localeCompare(b.type, 'pt'),
  status: (a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status),
  priority: (a, b) => PRIO_RANK[a.priority] - PRIO_RANK[b.priority],
  assignee: (a, b) => userName(a.assigneeId).localeCompare(userName(b.assigneeId), 'pt'),
  due: (a, b) => (a.due || '9999').localeCompare(b.due || '9999'),
  done: (a, b) => progressOf(a) - progressOf(b),
  spent: (a, b) => spentOf(a.id) - spentOf(b.id),
  points: (a, b) => (a.points ?? 0) - (b.points ?? 0),
};
/* Nomes das ordenações, para o seletor do celular (os cabeçalhos da tabela usam os mesmos nomes) */
const SORT_NOMES = { number: 'Chave', title: 'Título', type: 'Tipo', status: 'Status', priority: 'Prioridade', assignee: 'Responsável', due: 'Prazo', done: 'Progresso', spent: 'Tempo', points: 'Pontos' };
function sortedIssues() {
  const f = (Object.prototype.hasOwnProperty.call(SORTERS, ui.sortKey) && SORTERS[ui.sortKey]) || SORTERS.number;
  // Prazo: tarefa sem data fica no fim nos dois sentidos (senão ela subiria ao inverter a ordem)
  return filteredIssues().sort((a, b) => {
    if (ui.sortKey === 'due' && !!a.due !== !!b.due) return a.due ? -1 : 1;
    return f(a, b) * ui.sortDir;
  });
}
function viewLista() {
  const all = sortedIssues();
  const busca = parseQuery(ui.q);
  const unknown = [...new Set(busca.citar)];
  const unknownNote = unknown.length ? ` · filtro desconhecido “${esc(unknown.join('”, “'))}”: esse trecho foi buscado como texto` : '';
  // sem tarefa na tela: cita os filtros só se algum estiver ativo. Sem filtro, "+ Nova tarefa" só funciona se houver projeto
  const comFiltro = busca.filters.length > 0 || busca.words.length > 0 || !!(ui.fStatus || ui.fPrio || ui.fType || ui.fAssignee || ui.fSprint);
  const semTarefas = comFiltro ? 'Nenhuma tarefa encontrada com esses filtros.'
    : ui.project !== 'all' ? 'Este projeto ainda não tem tarefas.'
    : !flatProjects().length ? 'Nenhum projeto ainda. Crie um em Administração.'
    : 'Ainda não há tarefas. Crie a primeira com “+ Nova tarefa”.';
  const cfCols = ui.project !== 'all' ? fieldsOf(ui.project) : []; // com um projeto em foco, os campos viram colunas
  const shown = all.slice(0, ui.page * PAGE);
  const pageIds = shown.map((i) => i.id);
  const allPageSel = pageIds.length > 0 && pageIds.every((id) => ui.sel.has(id));
  const ariaSort = (k) => (ui.sortKey === k ? (ui.sortDir > 0 ? 'ascending' : 'descending') : 'none');
  const th = (k, label) => `<th scope="col" aria-sort="${ariaSort(k)}"><button type="button" class="th-btn" data-act="sort" data-key="${k}">${label}${ui.sortKey === k ? (ui.sortDir > 0 ? ' ▲' : ' ▼') : ''}</button></th>`;
  const sprintOpts = db.sprints.filter((s) => inScope(s.projectId)).map((s) => [s.id, ui.project === 'all' ? `${s.name} · ${proj(s.projectId)?.key || ''}` : s.name]);
  const selCount = ui.sel.size;
  const bulk = selCount ? `<div class="bulk" role="region" aria-label="Ações em lote">
      <strong>${plural(selCount, 'tarefa selecionada', 'tarefas selecionadas')}</strong>
      <label class="sr" for="bk-status">Novo status</label>
      <select id="bk-status" data-bulk="status"><option value="">Alterar status…</option>${STATUSES.map((s) => `<option>${esc(s)}</option>`).join('')}</select>
      <label class="sr" for="bk-prio">Nova prioridade</label>
      <select id="bk-prio" data-bulk="priority"><option value="">Alterar prioridade…</option>${PRIORITIES.map((s) => `<option>${esc(s)}</option>`).join('')}</select>
      <label class="sr" for="bk-who">Novo responsável</label>
      <select id="bk-who" data-bulk="assigneeId"><option value="">Alterar responsável…</option><option value="none">Sem responsável</option>${activeUsers().map((u) => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join('')}</select>
      <label class="sr" for="bk-sprint">Nova sprint</label>
      <select id="bk-sprint" data-bulk="sprintId"><option value="">Mover para sprint…</option><option value="none">Backlog</option>${sprintOpts.filter(([id]) => sprint(id).state !== 'closed').map(([id, n]) => `<option value="${esc(id)}">${esc(n)}</option>`).join('')}</select>
      <button type="button" class="danger small" data-act="bulk-delete">Excluir</button>
      <div class="grow"></div>
      <button type="button" class="ghost small" data-act="bulk-clear">Limpar seleção</button>
    </div>` : '';
  return `
    <div class="page-title"><h1>Lista</h1><div class="grow"></div>
      <button type="button" class="ghost" data-act="csv">Exportar CSV</button>
      <button type="button" class="primary" data-act="new">+ Nova tarefa</button></div>
    <div class="toolbar" role="search">
      <label class="sr" for="f-q">Buscar na lista</label>
      <input id="f-q" type="search" placeholder="Buscar: texto ou campo:valor" value="${esc(ui.q)}" autocomplete="off">
      <div class="sort-m">
        <label for="sort-key">Ordenar por</label>
        <select id="sort-key" data-filter="sortKey">${optHtml(Object.keys(SORTERS).map((k) => [k, SORT_NOMES[k]]), ui.sortKey, null)}</select>
        <button type="button" class="ghost small" data-act="sort-dir" aria-label="Inverter a ordem (atual: ${ui.sortDir > 0 ? 'Crescente' : 'Decrescente'})">${ui.sortDir > 0 ? 'Crescente' : 'Decrescente'} <span aria-hidden="true">${ui.sortDir > 0 ? '▲' : '▼'}</span></button>
      </div>
      <label class="sr" for="f-status">Status</label>
      <select id="f-status" data-filter="fStatus">${optHtml(STATUSES.map((s) => [s, s]), ui.fStatus, 'Todos os status')}</select>
      <label class="sr" for="f-type">Tipo</label>
      <select id="f-type" data-filter="fType">${optHtml(TYPES.map((s) => [s, s]), ui.fType, 'Todos os tipos')}</select>
      <label class="sr" for="f-prio">Prioridade</label>
      <select id="f-prio" data-filter="fPrio">${optHtml(PRIORITIES.map((s) => [s, s]), ui.fPrio, 'Todas as prioridades')}</select>
      <label class="sr" for="f-who">Responsável</label>
      <select id="f-who" data-filter="fAssignee">${optHtml(db.users.filter((u) => u.active || u.id === ui.fAssignee).map((u) => [u.id, u.name]), ui.fAssignee, 'Todos os responsáveis')}<option value="none" ${ui.fAssignee === 'none' ? 'selected' : ''}>Sem responsável</option></select>
      <label class="sr" for="f-sprint">Sprint</label>
      <select id="f-sprint" data-filter="fSprint">${optHtml(sprintOpts, ui.fSprint, 'Todas as sprints')}<option value="none" ${ui.fSprint === 'none' ? 'selected' : ''}>Sem sprint</option></select>
      <button type="button" class="ghost small" data-act="clear-filters">Limpar filtros</button>
      <button type="button" class="ghost small" data-act="save-filter">Salvar filtro</button>
    </div>
    <p class="hint">Exemplos: <code>status:andamento resp:ana</code>, <code>is:atrasada</code>, <code>prio:alta label:api login</code></p>
    ${bulk}
    <div class="table-wrap" tabindex="0" role="region" aria-label="Tarefas" aria-describedby="lista-count"><table class="tbl lista">
      <caption class="sr">Lista de tarefas. Use os botões dos títulos para abrir a tarefa.</caption>
      <thead><tr>
        <th scope="col" class="check"><label class="sr" for="sel-all">Selecionar todas desta página</label><input id="sel-all" type="checkbox" data-act="sel-all" ${allPageSel ? 'checked' : ''}></th>
        ${th('number', 'Chave')}${th('type', 'Tipo')}${th('title', 'Título')}${th('status', 'Status')}${th('priority', 'Prioridade')}${th('assignee', 'Responsável')}${th('due', 'Prazo')}${th('done', 'Progresso')}${th('spent', 'Tempo')}${th('points', 'Pontos')}${cfCols.map((f) => `<th scope="col">${esc(f.name)}</th>`).join('')}
      </tr></thead>
      <tbody>${shown.map((i) => {
        const pr = progressOf(i);
        return `<tr data-id="${esc(i.id)}" class="${ui.sel.has(i.id) ? 'selected' : ''}"${projStyle(i.projectId)}>
          <td class="check"><input type="checkbox" data-sel-issue="${esc(i.id)}" ${ui.sel.has(i.id) ? 'checked' : ''} aria-label="Selecionar ${esc(i.key)}"></td>
          <td data-label="Chave"><span class="key">${esc(i.key)}</span></td>
          <td data-label="Tipo">${esc(i.type)}</td>
          <td class="title-cell" data-label="Título">${i.parentId ? '<span class="muted">↳ </span>' : ''}${issueLink(i)} ${labelsHtml(i.labels)}</td>
          <td data-label="Status">${statusPill(i.status)}</td>
          <td data-label="Prioridade">${prioTag(i.priority)}</td>
          <td data-label="Responsável">${avatar(i.assigneeId)} ${esc(userName(i.assigneeId))}</td>
          <td class="${isOverdue(i) ? 'late' : ''}" data-label="Prazo">${isOverdue(i) ? '<span class="sr">Atrasada: </span>' : ''}${fmtDate(i.due)}</td>
          <td data-label="Progresso"><span class="bar sm" role="img" aria-label="${pr}%"><span style="width:${pr}%"></span></span> ${pr}%</td>
          <td data-label="Tempo">${fmtH(spentOf(i.id))}</td>
          <td data-label="Pontos">${i.points == null ? '' : fmtN(i.points)}</td>${cfCols.map((f) => `<td data-label="${esc(f.name)}">${esc(cfValue(i, f))}</td>`).join('')}
        </tr>`;
      }).join('')}</tbody>
    </table>${all.length ? '' : emptyState(semTarefas)}</div>
    <div class="pager">
      <p class="muted small" id="lista-count" aria-live="polite">Mostrando ${shown.length} de ${plural(all.length, 'tarefa', 'tarefas')}${unknownNote}</p>
      ${shown.length < all.length ? `<button type="button" class="ghost small" data-act="more">Mostrar mais ${Math.min(PAGE, all.length - shown.length)}</button>` : ''}
    </div>`;
}

/* ---------- Quadro (Kanban) ---------- */
function boardSprintId() {
  if (ui.boardSprint === 'active') {
    const s = ui.project !== 'all' ? activeSprint(ui.project) : null;
    return s ? s.id : 'all';
  }
  return ui.boardSprint;
}
function viewBoard() {
  const bs = boardSprintId();
  const list = scoped().filter((i) => bs === 'all' || (bs === 'none' ? !i.sprintId : i.sprintId === bs));
  const sprints = db.sprints.filter((s) => inScope(s.projectId));
  const sel = `<label class="sr" for="board-sprint">Sprint do quadro</label><select id="board-sprint" data-sel="board-sprint">
      <option value="active" ${ui.boardSprint === 'active' ? 'selected' : ''}>${ui.project === 'all' ? 'Sprint ativa (escolha um projeto)' : (activeSprint(ui.project) ? 'Sprint ativa' : 'Sprint ativa (nenhuma)')}</option>
      <option value="all" ${ui.boardSprint === 'all' ? 'selected' : ''}>Todas as tarefas</option>
      <option value="none" ${ui.boardSprint === 'none' ? 'selected' : ''}>Sem sprint</option>
      ${sprints.map((s) => `<option value="${esc(s.id)}" ${ui.boardSprint === s.id ? 'selected' : ''}>${esc(s.name)} (${SPRINT_STATE[s.state]})</option>`).join('')}
    </select>`;
  const cols = STATUSES.map((st) => {
    const items = list.filter((i) => i.status === st);
    const pts = items.reduce((a, i) => a + (i.points ?? 0), 0);
    return `<section class="col" aria-label="${esc(st)}">
      <div class="col-h"><span class="pill st${slugIdx(st)}">${esc(st)}</span><span class="muted small">${items.length} · ${fmtN(pts)} pts</span></div>
      <div class="col-b" data-drop-status="${esc(st)}">${items.map(cardIssue).join('') || '<div class="empty-drop">Solte aqui</div>'}</div>
    </section>`;
  }).join('');
  return `<div class="page-title"><h1>Quadro</h1><div class="grow"></div>${sel}</div>
    <p class="muted small">Arraste as tarefas entre colunas para mudar o status, ou abra a tarefa e altere o status pelo formulário.</p>
    <div class="board">${cols}</div>`;
}

/* ---------- Backlog e sprints ---------- */
function sprintCard(s) {
  const items = db.issues.filter((i) => i.sprintId === s.id);
  const pts = items.reduce((a, i) => a + (i.points ?? 0), 0);
  const doneN = items.filter((i) => i.status === 'Concluído').length; // "concluída" é só o status Concluído; Cancelado não entra
  return `<section class="card sprint ${s.state}" data-drop-sprint="${esc(s.id)}" aria-labelledby="sp-${esc(s.id)}">
    <div class="row">
      <h2 class="card-title" id="sp-${esc(s.id)}" style="margin:0">${esc(s.name)} <span class="muted small">${esc(proj(s.projectId)?.key)}</span></h2>
      <span class="pill plain">${SPRINT_STATE[s.state]}</span>
      <div class="grow"></div>
      <button type="button" class="ghost small" data-act="sprint-edit" data-id="${esc(s.id)}">Editar<span class="sr"> ${esc(s.name)}</span></button>
      ${s.state === 'planned' ? `<button type="button" class="small" data-act="sprint-start" data-id="${esc(s.id)}">Iniciar<span class="sr"> ${esc(s.name)}</span></button>
        <button type="button" class="ghost danger small" data-act="sprint-del" data-id="${esc(s.id)}">Excluir<span class="sr"> ${esc(s.name)}</span></button>` : ''}
      ${s.state === 'active' ? `<button type="button" class="small" data-act="sprint-close" data-id="${esc(s.id)}">Concluir sprint<span class="sr"> ${esc(s.name)}</span></button>` : ''}
    </div>
    <div class="muted small" style="margin:6px 0 10px">${s.start ? fmtDate(s.start) : 'sem data de início'} → ${s.end ? fmtDate(s.end) : 'sem data de fim'} · ${plural(items.length, 'tarefa', 'tarefas')} · ${fmtN(pts)} ${pts === 1 ? 'ponto' : 'pontos'} · ${plural(doneN, 'concluída', 'concluídas')}</div>
    <div class="stack">${items.map(rowMove).join('') || '<div class="empty-drop">Arraste tarefas para cá</div>'}</div>
  </section>`;
}
function viewBacklog() {
  const order = { active: 0, planned: 1, closed: 2 };
  const sprints = db.sprints.filter((s) => inScope(s.projectId))
    .sort((a, b) => order[a.state] - order[b.state] || (a.start || '9999-99-99').localeCompare(b.start || '9999-99-99')); // sprint sem início vai para o fim do seu grupo
  const back = scoped().filter((i) => !i.sprintId && isOpen(i)).sort((a, b) => PRIO_RANK[a.priority] - PRIO_RANK[b.priority]);
  return `
    <div class="page-title"><h1>Backlog e sprints</h1></div>
    <form class="card form-inline" data-form="sprint" aria-label="Nova sprint">
      ${projectField()}
      <label class="field" style="flex:1;min-width:180px"><span>Nome da sprint</span><input name="name" required></label>
      <label class="field"><span>Início</span><input name="start" type="date" value="${today()}" required></label>
      <label class="field"><span>Fim</span><input name="end" type="date" value="${addDays(today(), 13)}" required></label>
      <button class="primary" type="submit">Criar sprint</button>
    </form>
    <div class="grid2">
      <div>${sprints.map(sprintCard).join('') || emptyState('Nenhuma sprint. Crie a primeira acima.')}</div>
      <section class="card" data-drop-sprint="" aria-labelledby="h-backlog">
        <div class="row" style="margin-bottom:10px"><h2 class="card-title" id="h-backlog" style="margin:0">Backlog</h2><span class="muted small">${plural(back.length, 'tarefa aberta', 'tarefas abertas')}</span></div>
        <div class="stack">${back.map(rowMove).join('') || '<div class="empty-drop">Arraste uma tarefa até aqui para removê-la da sprint</div>'}</div>
      </section>
    </div>`;
}

/* ---------- Gantt ---------- */
function viewGantt() {
  const comDatas = scoped().filter((i) => i.start || i.due);
  // início depois do prazo não tem intervalo: a tarefa fica fora do Gantt (sem barra de 8 px e fora da escala) até a data ser corrigida; o aviso ao carregar diz qual
  const items = comDatas.filter((i) => !(i.start && i.due && i.start > i.due))
    .sort((a, b) => (a.start || a.due).localeCompare(b.start || b.due));
  if (!items.length) return `<div class="page-title"><h1>Gantt</h1></div>${emptyState(comDatas.length ? 'Nenhuma tarefa com intervalo válido: o início está depois do prazo em todas. Corrija as datas na tarefa.' : 'Nenhuma tarefa com datas. Defina início ou prazo nas tarefas.')}`;
  const starts = items.map((i) => i.start || i.due);
  const ends = items.map((i) => i.due || i.start);
  const min = starts.reduce((a, b) => (a < b ? a : b));
  const max = ends.reduce((a, b) => (a > b ? a : b));
  const days = Math.max(1, diffDays(min, max) + 1);
  if (days > 3660) return `<div class="page-title"><h1>Gantt</h1></div>${emptyState('O intervalo de datas passa de 10 anos e não cabe no Gantt. Revise as datas das tarefas.')}`;
  const t = today();
  const head = Array.from({ length: days }, (_, d) => {
    const day = addDays(min, d);
    const dow = new Date(day + 'T00:00:00Z').getUTCDay();
    return `<div class="gd ${dow === 0 || dow === 6 ? 'wk' : ''} ${day === t ? 'now' : ''}" style="width:${PX}px" title="${fmtDate(day)}">${day.slice(8)}</div>`;
  }).join('');
  const todayLeft = diffDays(min, t) * PX + PX / 2;
  const rows = items.map((i) => {
    const s = i.start || i.due;
    const e = i.due || i.start;
    const left = diffDays(min, s) * PX;
    const w = Math.max(8, (diffDays(s, e) + 1) * PX - 4);
    const late = isOverdue(i);
    const situacao = esc(i.status) + (late ? ', atrasada' : '');
    const pr = progressOf(i);
    return `<div class="grow-row">
      <div class="g-label"><span class="key">${esc(i.key)}</span> ${issueLink(i)}</div>
      <div class="g-track" style="width:${days * PX}px">
        <div class="g-bar st${slugIdx(i.status)}" style="left:${left}px;width:${w}px" title="${esc(i.key)} · ${esc(i.title)} · ${situacao} (${pr}%)">
          <button type="button" data-act="open" data-id="${esc(i.id)}" aria-label="${esc(i.key)} ${esc(i.title)}, ${situacao}, ${pr}%"></button><span style="width:${pr}%"></span>
        </div>${late ? `<span class="g-late" style="left:${left + w + 4}px" aria-hidden="true"></span>` : ''}
      </div></div>`;
  }).join('');
  const legenda = `<ul class="g-legend" aria-label="Legenda do Gantt">${STATUSES.map((s, k) => `<li><span class="g-bar st${k}" aria-hidden="true"></span>${esc(s)}</li>`).join('')}<li><span class="g-late" aria-hidden="true"></span>Atrasada</li><li><span class="g-bar prog" aria-hidden="true"><span style="width:60%"></span></span>Trecho cheio: progresso</li></ul>`;
  return `<div class="page-title"><h1>Gantt</h1><span class="muted">${fmtDate(min)} → ${fmtDate(max)}</span></div>
    ${legenda}
    <div class="gantt" data-inicio="${esc(min)}">
      <div class="g-head"><div class="g-label"><strong>Tarefa</strong></div><div class="g-days">${head}</div></div>
      <div style="position:relative">
        ${rows}
        ${todayLeft >= 0 && todayLeft <= days * PX ? `<div class="g-today" style="left:calc(var(--g-label-w, 300px) + ${todayLeft}px)" aria-hidden="true"></div>` : ''}
      </div>
    </div>`;
}
