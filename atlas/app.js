(() => {
  'use strict';

  /* ==================== Constantes ==================== */
  const KEY = 'atlas.v1';
  const STATUSES = ['Novo', 'Em andamento', 'Em revisão', 'Concluído', 'Cancelado'];
  const CLOSED = ['Concluído', 'Cancelado'];
  const TYPES = ['Épico', 'História', 'Tarefa', 'Bug', 'Funcionalidade', 'Suporte'];
  const PRIORITIES = ['Crítica', 'Alta', 'Normal', 'Baixa'];
  const PRIO_RANK = { 'Crítica': 0, 'Alta': 1, 'Normal': 2, 'Baixa': 3 };
  const SPRINT_STATE = { planned: 'Planejada', active: 'Ativa', closed: 'Concluída' };
  const REL = {
    blocks: { label: 'bloqueia', inv: 'é bloqueado por' },
    relates: { label: 'relaciona-se com', inv: 'relaciona-se com' },
    duplicates: { label: 'duplica', inv: 'é duplicado por' },
  };
  const VIEWS = [
    ['painel', 'Painel'], ['lista', 'Lista'], ['board', 'Board'], ['backlog', 'Backlog & Sprints'],
    ['gantt', 'Gantt'], ['roadmap', 'Roadmap'], ['wiki', 'Wiki'], ['relatorios', 'Relatórios'], ['admin', 'Administração'],
  ];
  const COLORS = ['#7c5cff', '#22c55e', '#f59e0b', '#ef4444', '#06b6d4', '#ec4899', '#84cc16'];
  const PX = 26; // largura de um dia no Gantt

  /* ==================== Utilitários ==================== */
  const $ = (s) => document.querySelector(s);
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => new Date().toLocaleDateString('en-CA'); // AAAA-MM-DD no fuso local
  const nowIso = () => new Date().toISOString();
  const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const diffDays = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
  const fmtDate = (d) => (d ? d.split('-').reverse().join('/') : '—');
  const fmtH = (h) => (Math.round(h * 100) / 100).toString().replace('.', ',') + 'h';
  const num = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const splitLabels = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);
  const initials = (n) => String(n || '?').split(' ').filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  const slugIdx = (s) => Math.max(0, STATUSES.indexOf(s));
  const prioIdx = (p) => Math.max(0, PRIORITIES.indexOf(p));
  const emptyState = (msg) => `<div class="empty">${msg}</div>`;
  const timeAgo = (iso) => {
    const s = (Date.now() - Date.parse(iso)) / 1000;
    if (s < 60) return 'agora';
    if (s < 3600) return Math.floor(s / 60) + ' min';
    if (s < 86400) return Math.floor(s / 3600) + ' h';
    return fmtDate(iso.slice(0, 10));
  };

  /* Markdown simples e seguro: escapa tudo antes de transformar */
  function inline(s) {
    return s
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  }
  function md(src) {
    if (!src || !src.trim()) return '<p class="muted">Sem conteúdo.</p>';
    const blocks = [];
    const text = esc(src).replace(/```([\s\S]*?)```/g, (_, code) => {
      blocks.push(`<pre><code>${code.trim()}</code></pre>`);
      return `\u0000${blocks.length - 1}\u0000`;
    });
    let out = '';
    let list = null;
    const closeList = () => { if (list) { out += `</${list}>`; list = null; } };
    for (const line of text.split('\n')) {
      let m;
      if ((m = line.match(/^(#{1,4})\s+(.*)/))) {
        closeList();
        const lvl = m[1].length + 2;
        out += `<h${lvl}>${inline(m[2])}</h${lvl}>`;
      } else if ((m = line.match(/^\s*[-*]\s+(.*)/))) {
        if (list !== 'ul') { closeList(); out += '<ul>'; list = 'ul'; }
        out += `<li>${inline(m[1])}</li>`;
      } else if ((m = line.match(/^\s*\d+\.\s+(.*)/))) {
        if (list !== 'ol') { closeList(); out += '<ol>'; list = 'ol'; }
        out += `<li>${inline(m[1])}</li>`;
      } else if (!line.trim()) {
        closeList();
      } else if (line.startsWith('\u0000')) {
        closeList();
        out += line;
      } else {
        closeList();
        out += `<p>${inline(line)}</p>`;
      }
    }
    closeList();
    return out.replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[+i]);
  }

  /* ==================== Estado ==================== */
  let db = null;
  const ui = {
    project: 'all', view: 'painel', q: '', fStatus: '', fPrio: '', fType: '', fAssignee: '', fSprint: '',
    sortKey: 'number', sortDir: 1, boardSprint: 'active', repSprint: '', wikiId: null, modal: null,
  };

  function blankIssue(over) {
    return Object.assign({
      id: uid(), key: '', number: 0, projectId: '', type: 'Tarefa', title: '', description: '',
      status: 'Novo', priority: 'Normal', assigneeId: '', reporterId: null, labels: [],
      start: '', due: '', estimate: 0, points: null, done: 0,
      parentId: null, sprintId: null, versionId: null, relations: [],
      createdAt: nowIso(), updatedAt: nowIso(), closedAt: null,
    }, over);
  }
  function addIssue(d, o) {
    const p = d.projects.find((x) => x.id === o.projectId);
    p.counter = (p.counter || 0) + 1;
    const i = blankIssue({ ...o, key: `${p.key}-${p.counter}`, number: p.counter });
    d.issues.push(i);
    return i;
  }

  function seed() {
    const t = today();
    const d = {
      meId: 'u1',
      users: [
        { id: 'u1', name: 'Você', color: COLORS[0] },
        { id: 'u2', name: 'Ana Souza', color: COLORS[1] },
        { id: 'u3', name: 'Bruno Lima', color: COLORS[2] },
        { id: 'u4', name: 'Carla Dias', color: COLORS[3] },
      ],
      projects: [
        { id: 'p1', key: 'WEB', name: 'Site institucional', description: 'Redesenho do site', parentId: null, counter: 0 },
        { id: 'p2', key: 'APP', name: 'Aplicativo mobile', description: 'Primeira versão do app', parentId: null, counter: 0 },
        { id: 'p3', key: 'API', name: 'Backend / API', description: 'Serviços usados pelo app', parentId: 'p2', counter: 0 },
      ],
      issues: [], sprints: [], versions: [], time: [], comments: [], activity: [], wiki: [],
    };
    d.sprints.push({ id: 's1', projectId: 'p1', name: 'Sprint 1', start: addDays(t, -7), end: addDays(t, 7), state: 'active' });
    d.sprints.push({ id: 's2', projectId: 'p1', name: 'Sprint 2', start: addDays(t, 8), end: addDays(t, 22), state: 'planned' });
    d.versions.push({ id: 'v1', projectId: 'p1', name: 'v1.0', due: addDays(t, 30), description: 'Primeira versão pública' });
    d.versions.push({ id: 'v2', projectId: 'p2', name: 'v0.1 beta', due: addDays(t, 45), description: 'Beta fechado' });

    const epic = addIssue(d, { projectId: 'p1', type: 'Épico', title: 'Nova home', priority: 'Alta', status: 'Em andamento', assigneeId: 'u2', start: addDays(t, -20), due: addDays(t, 25), done: 40, labels: ['marketing'], reporterId: 'u1',
      description: 'Reformular a página inicial com foco em conversão.\n\n## Objetivos\n- Aumentar cliques no CTA\n- Reduzir o tempo de carregamento\n\nReferência: [guia de estilo](https://example.com)' });
    const hero = addIssue(d, { projectId: 'p1', type: 'Funcionalidade', title: 'Hero com vídeo', parentId: epic.id, sprintId: 's1', status: 'Em andamento', priority: 'Normal', assigneeId: 'u3', points: 5, start: addDays(t, -5), due: addDays(t, 3), done: 60, versionId: 'v1', labels: ['frontend'], reporterId: 'u1' });
    addIssue(d, { projectId: 'p1', type: 'Tarefa', title: 'Otimizar imagens', parentId: epic.id, sprintId: 's1', status: 'Concluído', priority: 'Baixa', assigneeId: 'u2', points: 3, start: addDays(t, -7), due: addDays(t, -1), done: 100, closedAt: addDays(t, -1) + 'T12:00:00.000Z', versionId: 'v1', reporterId: 'u1' });
    const bug = addIssue(d, { projectId: 'p1', type: 'Bug', title: 'Menu quebra no iPhone SE', priority: 'Crítica', status: 'Novo', assigneeId: 'u1', points: 2, sprintId: 's1', due: addDays(t, -2), labels: ['mobile'], reporterId: 'u4' });
    addIssue(d, { projectId: 'p1', type: 'Suporte', title: 'Atualizar formulário de contato', priority: 'Normal', status: 'Novo', points: 1, reporterId: 'u1' });
    addIssue(d, { projectId: 'p1', type: 'História', title: 'Blog com categorias', priority: 'Baixa', status: 'Novo', points: 8, reporterId: 'u1' });

    const appEpic = addIssue(d, { projectId: 'p2', type: 'Épico', title: 'Login com biometria', priority: 'Alta', status: 'Novo', assigneeId: 'u3', start: addDays(t, 5), due: addDays(t, 60), reporterId: 'u1' });
    const loginScreen = addIssue(d, { projectId: 'p2', type: 'História', title: 'Tela de login', parentId: appEpic.id, priority: 'Alta', status: 'Em revisão', assigneeId: 'u4', points: 5, start: addDays(t, 2), due: addDays(t, 10), done: 90, reporterId: 'u1' });
    const api = addIssue(d, { projectId: 'p3', type: 'Tarefa', title: 'Endpoint de autenticação', priority: 'Alta', status: 'Em andamento', assigneeId: 'u3', points: 5, start: addDays(t, -3), due: addDays(t, 7), done: 50, labels: ['api'], reporterId: 'u1' });

    loginScreen.relations.push({ type: 'blocks', targetId: api.id });
    bug.relations.push({ type: 'relates', targetId: hero.id });

    d.time.push({ id: uid(), issueId: hero.id, userId: 'u3', hours: 4, date: t, comment: 'Vídeo do hero' });
    d.time.push({ id: uid(), issueId: api.id, userId: 'u3', hours: 2.5, date: addDays(t, -1), comment: 'Modelagem do token' });
    d.comments.push({ id: uid(), issueId: hero.id, userId: 'u2', text: 'Precisamos validar o CTA com o time de marketing antes de fechar.', at: nowIso() });
    d.activity.push({ id: uid(), issueId: hero.id, projectId: 'p1', userId: 'u3', text: 'alterou o progresso para 60%', at: nowIso() });
    d.wiki.push({ id: 'w1', projectId: 'p1', title: 'Bem-vindo', body: '# Wiki do projeto\n\nUse esta área para guias, decisões e documentação.\n\n- Use **negrito** e *itálico*\n- Links: [exemplo](https://example.com)\n- Blocos de código com três crases', updatedAt: nowIso() });
    return d;
  }

  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY));
      if (d && Array.isArray(d.projects) && Array.isArray(d.issues)) return d;
    } catch (_) { /* dados corrompidos: recria exemplo */ }
    const d = seed();
    localStorage.setItem(KEY, JSON.stringify(d));
    return d;
  }
  function save() { localStorage.setItem(KEY, JSON.stringify(db)); }
  function commit(fn) { if (fn) fn(); save(); render(); }
  function logAct(i, text) {
    db.activity.unshift({ id: uid(), issueId: i.id, projectId: i.projectId, userId: db.meId, text, at: nowIso() });
    db.activity.length = Math.min(db.activity.length, 500);
  }

  /* ==================== Consultas ==================== */
  const proj = (id) => db.projects.find((p) => p.id === id);
  const user = (id) => db.users.find((u) => u.id === id);
  const issue = (id) => db.issues.find((i) => i.id === id);
  const sprint = (id) => db.sprints.find((s) => s.id === id);
  const userName = (id) => (user(id) ? user(id).name : '—');
  const isOpen = (i) => !CLOSED.includes(i.status);
  const isOverdue = (i) => !!i.due && isOpen(i) && i.due < today();
  const spentOf = (id) => db.time.filter((t) => t.issueId === id).reduce((a, t) => a + t.hours, 0);
  const activeSprint = (pid) => db.sprints.find((s) => s.projectId === pid && s.state === 'active');

  function flatProjects() {
    const out = [];
    const walk = (pid) => db.projects.filter((p) => p.parentId === pid).forEach((p) => { out.push(p); walk(p.id); });
    walk(null);
    return out;
  }
  function depth(p) {
    let d = 0; let cur = p;
    while (cur && cur.parentId) { cur = proj(cur.parentId); if (cur) d++; }
    return d;
  }
  function scopeSet() {
    if (ui.project === 'all') return null;
    const out = new Set();
    const walk = (id) => { out.add(id); db.projects.filter((p) => p.parentId === id).forEach((c) => walk(c.id)); };
    walk(ui.project);
    return out;
  }
  function inScope(projectId) { const s = scopeSet(); return !s || s.has(projectId); }
  function scoped() { return db.issues.filter((i) => inScope(i.projectId)); }
  function visibleProjects() { return flatProjects().filter((p) => inScope(p.id)); }

  function relationsOf(i) {
    const out = i.relations
      .map((r, idx) => ({ label: REL[r.type].label, other: issue(r.targetId), idx, removable: true }))
      .filter((x) => x.other);
    db.issues.forEach((x) => x.relations.forEach((r) => {
      if (r.targetId === i.id) out.push({ label: REL[r.type].inv, other: x, removable: false });
    }));
    return out;
  }

  /* ==================== Ações sobre dados ==================== */
  function setStatus(i, s) {
    if (i.status === s) return;
    const old = i.status;
    i.status = s;
    if (CLOSED.includes(s)) {
      i.closedAt = nowIso();
      if (s === 'Concluído') i.done = 100;
    } else {
      i.closedAt = null;
    }
    logAct(i, `alterou o status de "${old}" para "${s}"`);
  }
  function applyField(i, field, v) {
    switch (field) {
      case 'title': if (v.trim()) i.title = v.trim(); break;
      case 'description': i.description = v; break;
      case 'status': setStatus(i, v); break;
      case 'priority':
        if (v !== i.priority) { logAct(i, `alterou a prioridade para "${v}"`); i.priority = v; }
        break;
      case 'type': i.type = v; break;
      case 'assigneeId':
        if (v !== i.assigneeId) { i.assigneeId = v; logAct(i, `atribuiu a ${v ? userName(v) : 'ninguém'}`); }
        break;
      case 'sprintId': {
        const nv = v || null;
        if (nv !== i.sprintId) { i.sprintId = nv; logAct(i, nv ? `adicionou à ${sprint(nv).name}` : 'removeu da sprint'); }
        break;
      }
      case 'versionId': i.versionId = v || null; break;
      case 'parentId': if (v !== i.id) i.parentId = v || null; break;
      case 'labels': i.labels = splitLabels(v); break;
      case 'start': i.start = v; break;
      case 'due':
        if (v !== i.due) { i.due = v; logAct(i, `alterou o prazo para ${fmtDate(v)}`); }
        break;
      case 'estimate': i.estimate = num(v); break;
      case 'points': i.points = v === '' ? null : num(v); break;
      case 'done':
        i.done = clamp(Math.round(num(v)), 0, 100);
        if (i.done === 100 && isOpen(i)) setStatus(i, 'Concluído');
        logAct(i, `alterou o progresso para ${i.done}%`);
        break;
    }
    i.updatedAt = nowIso();
  }
  function removeIssues(ids) {
    const set = new Set(ids);
    db.issues = db.issues.filter((i) => !set.has(i.id));
    db.issues.forEach((i) => {
      i.relations = i.relations.filter((r) => !set.has(r.targetId));
      if (set.has(i.parentId)) i.parentId = null;
    });
    db.time = db.time.filter((t) => !set.has(t.issueId));
    db.comments = db.comments.filter((c) => !set.has(c.issueId));
    db.activity = db.activity.filter((a) => !set.has(a.issueId));
  }

  /* ==================== Componentes ==================== */
  function avatar(id) {
    const u = user(id);
    return u
      ? `<span class="avatar" style="background:${u.color}" title="${esc(u.name)}">${esc(initials(u.name))}</span>`
      : '<span class="avatar none" title="Sem responsável">–</span>';
  }
  function labelsHtml(labels) {
    return labels.map((l) => `<span class="label">${esc(l)}</span>`).join('');
  }
  function kpi(label, val, cls = '') {
    return `<div class="kpi ${cls}"><div class="kv">${val}</div><div class="kl">${label}</div></div>`;
  }
  function rowIssue(i) {
    return `<div class="row-i" draggable="true" data-drag="${i.id}" data-act="open" data-id="${i.id}">
      <span class="key">${i.key}</span>
      <span class="grow ellipsis">${esc(i.title)}</span>
      <span class="pill st${slugIdx(i.status)}">${esc(i.status)}</span>
      ${i.due ? `<span class="small ${isOverdue(i) ? 'late' : 'muted'}">${fmtDate(i.due)}</span>` : ''}
      ${avatar(i.assigneeId)}
    </div>`;
  }
  function rowMove(i) {
    const opts = db.sprints
      .filter((s) => s.projectId === i.projectId && s.state !== 'closed')
      .map((s) => `<option value="${s.id}" ${s.id === i.sprintId ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
    return `<div class="row-i" draggable="true" data-drag="${i.id}" data-act="open" data-id="${i.id}">
      <span class="key">${i.key}</span>
      <span class="grow ellipsis">${esc(i.title)}</span>
      ${i.points != null ? `<span class="pts">${i.points} pts</span>` : ''}
      <span class="pill st${slugIdx(i.status)}">${esc(i.status)}</span>
      <select class="mini" data-move="${i.id}" title="Mover para sprint"><option value="">Backlog</option>${opts}</select>
    </div>`;
  }
  function cardIssue(i) {
    return `<article class="card-i" draggable="true" data-drag="${i.id}" data-act="open" data-id="${i.id}">
      <div class="ci-top"><span class="key">${i.key}</span><span class="prio p${prioIdx(i.priority)}">${esc(i.priority)}</span></div>
      <div class="ci-title">${esc(i.title)}</div>
      ${i.labels.length ? `<div class="labels">${labelsHtml(i.labels)}</div>` : ''}
      <div class="ci-meta">
        ${i.points != null ? `<span class="pts">${i.points} pts</span>` : '<span></span>'}
        ${i.due ? `<span class="small ${isOverdue(i) ? 'late' : 'muted'}">${fmtDate(i.due)}</span>` : ''}
        ${avatar(i.assigneeId)}
      </div>
      ${i.done ? `<div class="bar sm"><span style="width:${i.done}%"></span></div>` : ''}
    </article>`;
  }
  function activityHtml(list) {
    if (!list.length) return '<p class="muted">Sem atividade.</p>';
    return `<ul class="feed">${list.map((a) => {
      const i = issue(a.issueId);
      return `<li><span class="muted small">${timeAgo(a.at)} · ${esc(userName(a.userId))}</span>
        <div>${i ? `<a data-act="open" data-id="${i.id}">${i.key}</a> ` : ''}${esc(a.text)}</div></li>`;
    }).join('')}</ul>`;
  }
  function bars(rows) {
    const max = Math.max(1, ...rows.map((r) => r[1]));
    return rows.map(([label, val, cls]) => `<div class="bar-row">
      <span class="bl">${esc(label)}</span>
      <div class="bar lg"><span class="${cls || ''}" style="width:${(val / max) * 100}%"></span></div>
      <span class="bv">${val}</span></div>`).join('');
  }
  const optHtml = (arr, cur, empty) =>
    (empty === null ? '' : `<option value="">${empty}</option>`) +
    arr.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(cur ?? '') ? 'selected' : ''}>${esc(l)}</option>`).join('');
  function projectOptions(selected) {
    return flatProjects().map((p) => `<option value="${p.id}" ${p.id === selected ? 'selected' : ''}>${'— '.repeat(depth(p))}${esc(p.key)} · ${esc(p.name)}</option>`).join('');
  }
  function projectField(name = 'projectId') {
    if (ui.project === 'all') return `<select name="${name}">${projectOptions(db.projects[0] && db.projects[0].id)}</select>`;
    return `<input type="hidden" name="${name}" value="${ui.project}">`;
  }

  /* ==================== Visões ==================== */
  function viewPainel() {
    const is = scoped();
    const open = is.filter(isOpen);
    const mine = open.filter((i) => i.assigneeId === db.meId);
    const late = open.filter(isOverdue);
    const t = today();
    const soon = open.filter((i) => i.due && i.due >= t && i.due <= addDays(t, 7)).sort((a, b) => a.due.localeCompare(b.due));
    const weekAgo = addDays(t, -6);
    const hrs = db.time.filter((x) => x.date >= weekAgo && inScope(issue(x.issueId)?.projectId)).reduce((a, x) => a + x.hours, 0);
    const acts = db.activity.filter((a) => inScope(a.projectId)).slice(0, 12);
    const projCards = visibleProjects().map((p) => {
      const pi = db.issues.filter((i) => i.projectId === p.id);
      const o = pi.filter(isOpen).length;
      const pct = pi.length ? Math.round(pi.reduce((a, i) => a + i.done, 0) / pi.length) : 0;
      return `<button class="proj-card" data-act="select-project" data-id="${p.id}">
        <span class="key">${p.key}</span><strong>${esc(p.name)}</strong>
        <span class="muted small">${o} abertas de ${pi.length}</span>
        <div class="bar"><span style="width:${pct}%"></span></div></button>`;
    }).join('');
    return `
      <div class="page-title"><h1>Painel</h1>
        <span class="muted">${ui.project === 'all' ? 'Todos os projetos' : 'Projeto: ' + esc(proj(ui.project)?.name)}</span></div>
      <div class="kpis">
        ${kpi('Abertas', open.length)}
        ${kpi('Minhas abertas', mine.length)}
        ${kpi('Atrasadas', late.length, late.length ? 'danger' : '')}
        ${kpi('Horas (7 dias)', fmtH(hrs))}
      </div>
      <h3 class="sec">Projetos</h3>
      <div class="proj-grid">${projCards || emptyState('Nenhum projeto.')}</div>
      <div class="grid2" style="margin-top:14px">
        <section class="card"><h3>Vencendo nos próximos 7 dias</h3>
          ${soon.length ? `<div class="rows">${soon.map(rowIssue).join('')}</div>` : '<p class="muted">Nada vencendo na próxima semana.</p>'}</section>
        <section class="card"><h3>Atividade recente</h3>${activityHtml(acts)}</section>
      </div>`;
  }

  function filteredIssues() {
    const q = ui.q.trim().toLowerCase();
    return scoped().filter((i) =>
      (!q || `${i.key} ${i.title} ${i.labels.join(' ')}`.toLowerCase().includes(q)) &&
      (!ui.fStatus || i.status === ui.fStatus) &&
      (!ui.fPrio || i.priority === ui.fPrio) &&
      (!ui.fType || i.type === ui.fType) &&
      (!ui.fAssignee || (ui.fAssignee === 'none' ? !i.assigneeId : i.assigneeId === ui.fAssignee)) &&
      (!ui.fSprint || (ui.fSprint === 'none' ? !i.sprintId : i.sprintId === ui.fSprint)));
  }
  const SORTERS = {
    number: (a, b) => (a.projectId === b.projectId ? a.number - b.number : a.key.localeCompare(b.key)),
    title: (a, b) => a.title.localeCompare(b.title, 'pt'),
    type: (a, b) => a.type.localeCompare(b.type, 'pt'),
    status: (a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status),
    priority: (a, b) => PRIO_RANK[a.priority] - PRIO_RANK[b.priority],
    assignee: (a, b) => userName(a.assigneeId).localeCompare(userName(b.assigneeId), 'pt'),
    due: (a, b) => (a.due || '9999').localeCompare(b.due || '9999'),
    done: (a, b) => a.done - b.done,
    spent: (a, b) => spentOf(a.id) - spentOf(b.id),
    points: (a, b) => (a.points ?? 0) - (b.points ?? 0),
  };
  function viewLista() {
    const f = SORTERS[ui.sortKey] || SORTERS.number;
    const list = filteredIssues().sort((a, b) => f(a, b) * ui.sortDir);
    const th = (k, label) => `<th class="sortable" data-act="sort" data-key="${k}">${label}${ui.sortKey === k ? (ui.sortDir > 0 ? ' ▲' : ' ▼') : ''}</th>`;
    const sprintOpts = db.sprints.filter((s) => inScope(s.projectId)).map((s) => [s.id, s.name]);
    return `
      <div class="page-title"><h1>Lista</h1><div class="grow"></div>
        <button class="ghost" data-act="csv">Exportar CSV</button>
        <button class="primary" data-act="new">+ Nova tarefa</button></div>
      <div class="toolbar">
        <input id="f-q" type="search" placeholder="Filtrar por chave, título ou rótulo…" value="${esc(ui.q)}">
        <select data-filter="fStatus">${optHtml(STATUSES.map((s) => [s, s]), ui.fStatus, 'Todos os status')}</select>
        <select data-filter="fPrio">${optHtml(PRIORITIES.map((s) => [s, s]), ui.fPrio, 'Todas as prioridades')}</select>
        <select data-filter="fType">${optHtml(TYPES.map((s) => [s, s]), ui.fType, 'Todos os tipos')}</select>
        <select data-filter="fAssignee">${optHtml(db.users.map((u) => [u.id, u.name]), ui.fAssignee, 'Qualquer responsável')}<option value="none" ${ui.fAssignee === 'none' ? 'selected' : ''}>Sem responsável</option></select>
        <select data-filter="fSprint">${optHtml(sprintOpts, ui.fSprint, 'Qualquer sprint')}<option value="none" ${ui.fSprint === 'none' ? 'selected' : ''}>Sem sprint</option></select>
        <button class="ghost small" data-act="clear-filters">Limpar</button>
      </div>
      <div class="table-wrap"><table class="tbl">
        <thead><tr>${th('number', 'Chave')}${th('type', 'Tipo')}${th('title', 'Título')}${th('status', 'Status')}${th('priority', 'Prioridade')}${th('assignee', 'Responsável')}${th('due', 'Prazo')}${th('done', 'Progresso')}${th('spent', 'Tempo')}${th('points', 'Pts')}</tr></thead>
        <tbody>${list.map((i) => `<tr data-act="open" data-id="${i.id}" class="${isOverdue(i) ? 'late-row' : ''}">
          <td><span class="key">${i.key}</span></td>
          <td>${esc(i.type)}</td>
          <td>${i.parentId ? '<span class="muted">↳ </span>' : ''}${esc(i.title)} ${labelsHtml(i.labels)}</td>
          <td><span class="pill st${slugIdx(i.status)}">${esc(i.status)}</span></td>
          <td><span class="prio p${prioIdx(i.priority)}">${esc(i.priority)}</span></td>
          <td>${avatar(i.assigneeId)} ${esc(userName(i.assigneeId))}</td>
          <td>${fmtDate(i.due)}</td>
          <td><div class="bar sm" style="width:90px"><span style="width:${i.done}%"></span></div>${i.done}%</td>
          <td>${fmtH(spentOf(i.id))}</td>
          <td>${i.points ?? ''}</td>
        </tr>`).join('')}</tbody>
      </table>${list.length ? '' : emptyState('Nenhuma tarefa encontrada com esses filtros.')}</div>
      <p class="muted small">${list.length} tarefa(s)</p>`;
  }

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
    const sel = `<select data-sel="board-sprint">
      <option value="active" ${ui.boardSprint === 'active' ? 'selected' : ''}>Sprint ativa</option>
      <option value="all" ${ui.boardSprint === 'all' ? 'selected' : ''}>Todas as tarefas</option>
      <option value="none" ${ui.boardSprint === 'none' ? 'selected' : ''}>Sem sprint</option>
      ${sprints.map((s) => `<option value="${s.id}" ${ui.boardSprint === s.id ? 'selected' : ''}>${esc(s.name)} (${SPRINT_STATE[s.state]})</option>`).join('')}
    </select>`;
    const cols = STATUSES.map((st) => {
      const items = list.filter((i) => i.status === st);
      const pts = items.reduce((a, i) => a + (i.points ?? 0), 0);
      return `<div class="col">
        <div class="col-h"><span class="pill st${slugIdx(st)}">${st}</span><span class="muted small">${items.length} · ${pts} pts</span></div>
        <div class="col-b" data-drop-status="${st}">${items.map(cardIssue).join('') || '<div class="empty-drop">Solte aqui</div>'}</div>
      </div>`;
    }).join('');
    return `<div class="page-title"><h1>Board</h1><div class="grow"></div>${sel}</div>
      <p class="muted small">Arraste as tarefas entre colunas para mudar o status.</p>
      <div class="board">${cols}</div>`;
  }

  function sprintCard(s) {
    const items = db.issues.filter((i) => i.sprintId === s.id);
    const pts = items.reduce((a, i) => a + (i.points ?? 0), 0);
    const doneN = items.filter((i) => !isOpen(i)).length;
    return `<section class="card sprint ${s.state}" data-drop-sprint="${s.id}">
      <div class="row">
        <h3 style="margin:0">${esc(s.name)} <span class="muted small">${proj(s.projectId)?.key}</span></h3>
        <span class="pill">${SPRINT_STATE[s.state]}</span>
        <div class="grow"></div>
        ${s.state === 'planned' ? `<button class="small" data-act="sprint-start" data-id="${s.id}">Iniciar</button>
          <button class="ghost danger small" data-act="sprint-del" data-id="${s.id}">Excluir</button>` : ''}
        ${s.state === 'active' ? `<button class="small" data-act="sprint-close" data-id="${s.id}">Concluir sprint</button>` : ''}
      </div>
      <div class="muted small" style="margin:6px 0 10px">${fmtDate(s.start)} → ${fmtDate(s.end)} · ${items.length} tarefas · ${pts} pts · ${doneN} concluídas</div>
      <div class="stack">${items.map(rowMove).join('') || '<div class="empty-drop">Arraste tarefas para cá</div>'}</div>
    </section>`;
  }
  function viewBacklog() {
    const order = { active: 0, planned: 1, closed: 2 };
    const sprints = db.sprints.filter((s) => inScope(s.projectId))
      .sort((a, b) => order[a.state] - order[b.state] || a.start.localeCompare(b.start));
    const back = scoped().filter((i) => !i.sprintId && isOpen(i)).sort((a, b) => PRIO_RANK[a.priority] - PRIO_RANK[b.priority]);
    return `
      <div class="page-title"><h1>Backlog & Sprints</h1></div>
      <form class="card form-inline" data-form="sprint">
        ${projectField()}
        <input name="name" placeholder="Nome da sprint" required>
        <input name="start" type="date" value="${today()}" required>
        <input name="end" type="date" value="${addDays(today(), 13)}" required>
        <button class="primary" type="submit">Criar sprint</button>
      </form>
      <div class="grid2">
        <div>${sprints.map(sprintCard).join('') || emptyState('Nenhuma sprint. Crie a primeira acima.')}</div>
        <section class="card" data-drop-sprint="">
          <div class="row" style="margin-bottom:10px"><h3 style="margin:0">Backlog</h3><span class="muted small">${back.length} tarefas abertas</span></div>
          <div class="stack">${back.map(rowMove).join('') || '<div class="empty-drop">Arraste para cá para tirar da sprint</div>'}</div>
        </section>
      </div>`;
  }

  function viewGantt() {
    const items = scoped().filter((i) => i.start || i.due)
      .sort((a, b) => (a.start || a.due).localeCompare(b.start || b.due));
    if (!items.length) return emptyState('Nenhuma tarefa com datas. Defina início ou prazo nas tarefas.');
    const starts = items.map((i) => i.start || i.due);
    const ends = items.map((i) => i.due || i.start);
    const min = starts.reduce((a, b) => (a < b ? a : b));
    const max = ends.reduce((a, b) => (a > b ? a : b));
    const days = Math.max(1, diffDays(min, max) + 1);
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
      const w = (diffDays(s, e) + 1) * PX - 4;
      return `<div class="grow-row">
        <div class="g-label" data-act="open" data-id="${i.id}"><span class="key">${i.key}</span> ${esc(i.title)}</div>
        <div class="g-track" style="width:${days * PX}px">
          <div class="g-bar st${slugIdx(i.status)}" style="left:${left}px;width:${Math.max(8, w)}px" data-act="open" data-id="${i.id}" title="${esc(i.title)} (${i.done}%)"><span style="width:${i.done}%"></span></div>
        </div></div>`;
    }).join('');
    return `<div class="page-title"><h1>Gantt</h1><span class="muted">${fmtDate(min)} → ${fmtDate(max)}</span></div>
      <div class="gantt">
        <div class="g-head"><div class="g-label"><strong>Tarefa</strong></div><div class="g-days">${head}</div></div>
        <div style="position:relative">
          ${rows}
          ${todayLeft >= 0 && todayLeft <= days * PX ? `<div class="g-today" style="left:${todayLeft + 300}px"></div>` : ''}
        </div>
      </div>`;
  }

  function viewRoadmap() {
    const vs = db.versions.filter((v) => inScope(v.projectId))
      .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
    const cardFor = (title, sub, items, actHtml = '') => {
      const pct = items.length ? Math.round(items.reduce((a, i) => a + i.done, 0) / items.length) : 0;
      return `<section class="card">
        <div class="row"><h3 style="margin:0">${esc(title)}</h3><div class="grow"></div>${actHtml}</div>
        <div class="small muted" style="margin:4px 0">${sub}</div>
        <div class="bar"><span style="width:${pct}%"></span></div>
        <div class="small muted">${pct}% concluído · ${items.length} tarefas</div>
        <div class="stack" style="margin-top:10px">${items.map(rowIssue).join('') || '<p class="muted small">Sem tarefas.</p>'}</div>
      </section>`;
    };
    const cards = vs.map((v) => {
      const items = db.issues.filter((i) => i.versionId === v.id);
      const late = v.due && v.due < today() && items.some(isOpen);
      const sub = `${proj(v.projectId)?.key} · ${v.description ? esc(v.description) + ' · ' : ''}<span class="${late ? 'late' : ''}">${v.due ? 'Entrega: ' + fmtDate(v.due) : 'Sem data'}</span>`;
      return cardFor(v.name, sub, items, `<button class="ghost danger small" data-act="version-del" data-id="${v.id}">Excluir</button>`);
    }).join('');
    const semVersao = scoped().filter((i) => !i.versionId && isOpen(i));
    const extra = semVersao.length ? cardFor('Sem versão', 'Tarefas abertas sem versão de destino', semVersao) : '';
    return `<div class="page-title"><h1>Roadmap</h1></div>
      <form class="card form-inline" data-form="version">
        ${projectField()}
        <input name="name" placeholder="Nome da versão (ex.: v2.0)" required>
        <input name="due" type="date">
        <input name="description" placeholder="Descrição" style="flex:1;min-width:200px">
        <button class="primary" type="submit">Criar versão</button>
      </form>
      <div class="grid2">${cards}${extra}</div>
      ${!vs.length && !extra ? emptyState('Nenhuma versão. Crie uma para planejar entregas.') : ''}`;
  }

  function viewWiki() {
    const pages = db.wiki.filter((p) => inScope(p.projectId));
    const cur = pages.find((p) => p.id === ui.wikiId) || pages[0];
    ui.wikiId = cur ? cur.id : null;
    const nav = pages.map((p) => `<button class="nav-item ${cur && p.id === cur.id ? 'active' : ''}" data-act="wiki-select" data-id="${p.id}">
      ${esc(p.title)} <span class="muted small">${proj(p.projectId)?.key}</span></button>`).join('') || '<p class="muted small">Sem páginas.</p>';
    const editor = cur ? `<div class="wiki-edit">
        <div class="row">
          <input class="title-input" data-wtitle="${cur.id}" value="${esc(cur.title)}">
          <select data-wproj="${cur.id}">${projectOptions(cur.projectId)}</select>
          <button class="ghost danger small" data-act="wiki-del" data-id="${cur.id}">Excluir</button>
        </div>
        <div class="split">
          <textarea data-wbody="${cur.id}" placeholder="Escreva em Markdown">${esc(cur.body)}</textarea>
          <div class="md" id="wiki-prev">${md(cur.body)}</div>
        </div>
      </div>` : emptyState('Crie uma página para começar.');
    return `<div class="page-title"><h1>Wiki</h1><div class="grow"></div><button class="primary" data-act="wiki-new">+ Nova página</button></div>
      <div class="wiki-layout"><aside class="card wiki-nav">${nav}</aside><section>${editor}</section></div>`;
  }

  function burndown(sp) {
    const items = db.issues.filter((i) => i.sprintId === sp.id);
    const unit = (i) => i.points ?? 1;
    const total = items.reduce((a, i) => a + unit(i), 0);
    const days = Math.max(1, diffDays(sp.start, sp.end) + 1);
    const t = today();
    const pts = [];
    for (let d = 0; d < days; d++) {
      const day = addDays(sp.start, d);
      if (day > t) { pts.push(null); continue; }
      const remaining = items.reduce((a, i) => {
        const closedBy = CLOSED.includes(i.status) && (i.closedAt ? i.closedAt.slice(0, 10) : '0000') <= day;
        return a + (closedBy ? 0 : unit(i));
      }, 0);
      pts.push(remaining);
    }
    return { total, days, pts };
  }
  function burndownSvg(sp) {
    const b = burndown(sp);
    const W = 640; const H = 220; const pad = 30;
    const tot = b.total || 1;
    const n = Math.max(1, b.days - 1);
    const X = (d) => pad + (d / n) * (W - 2 * pad);
    const Y = (v) => H - pad - (v / tot) * (H - 2 * pad);
    const ideal = `${X(0)},${Y(b.total)} ${X(n)},${Y(0)}`;
    const actual = b.pts.map((v, d) => (v == null ? null : `${X(d)},${Y(v)}`)).filter(Boolean).join(' ');
    return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Burndown">
      <line x1="${pad}" y1="${H - pad}" x2="${W - pad}" y2="${H - pad}" class="axis"/>
      <line x1="${pad}" y1="${pad}" x2="${pad}" y2="${H - pad}" class="axis"/>
      <polyline points="${ideal}" class="ideal"/>
      <polyline points="${actual}" class="actual"/>
      <text x="4" y="${Y(b.total) + 4}" class="lbl">${b.total}</text>
      <text x="${pad}" y="${H - 8}" class="lbl">${fmtDate(sp.start)}</text>
      <text x="${W - pad}" y="${H - 8}" text-anchor="end" class="lbl">${fmtDate(sp.end)}</text>
    </svg>
    <p class="muted small">Linha tracejada: ideal. Linha roxa: restante real (pontos; tarefas sem pontos contam 1).</p>`;
  }
  function viewReports() {
    const is = scoped();
    const sprints = db.sprints.filter((s) => inScope(s.projectId));
    const rs = sprints.find((s) => s.id === ui.repSprint) || sprints.find((s) => s.state === 'active') || sprints[0];
    const byStatus = STATUSES.map((s, k) => [s, is.filter((i) => i.status === s).length, `st${k}`]);
    const byPrio = PRIORITIES.map((p, k) => [p, is.filter((i) => i.priority === p).length, `p${k}`]);
    const people = db.users.map((u) => {
      const mine = is.filter((i) => i.assigneeId === u.id);
      const openMine = mine.filter(isOpen);
      const hrs = db.time
        .filter((t) => t.userId === u.id && is.some((i) => i.id === t.issueId))
        .reduce((a, t) => a + t.hours, 0);
      return { name: u.name, open: openMine.length, pts: openMine.reduce((a, i) => a + (i.points ?? 0), 0), hrs };
    }).filter((u) => u.open || u.hrs);
    const peopleRows = people.map((u) => `<tr><td>${esc(u.name)}</td><td>${u.open}</td><td>${u.pts}</td><td>${fmtH(u.hrs)}</td></tr>`).join('');
    return `<div class="page-title"><h1>Relatórios</h1></div>
      <div class="grid2">
        <section class="card"><h3>Tarefas por status</h3>${bars(byStatus)}</section>
        <section class="card"><h3>Tarefas por prioridade</h3>${bars(byPrio)}</section>
      </div>
      <section class="card" style="margin-top:14px"><h3>Carga por pessoa</h3>
        ${peopleRows ? `<table class="tbl small"><thead><tr><th>Pessoa</th><th>Abertas</th><th>Pts abertos</th><th>Horas registradas</th></tr></thead><tbody>${peopleRows}</tbody></table>` : '<p class="muted">Sem dados.</p>'}
      </section>
      <section class="card" style="margin-top:14px"><div class="row" style="margin-bottom:10px"><h3 style="margin:0">Burndown</h3><div class="grow"></div>
        ${rs ? `<select data-rep="sprint">${optHtml(sprints.map((s) => [s.id, s.name]), rs.id, null)}</select>` : ''}</div>
        ${rs ? burndownSvg(rs) : emptyState('Crie uma sprint para ver o burndown.')}
      </section>`;
  }

  function viewAdmin() {
    const projRows = flatProjects().map((p) => {
      const n = db.issues.filter((i) => i.projectId === p.id).length;
      return `<tr><td><span class="key">${p.key}</span></td><td>${'&nbsp;&nbsp;&nbsp;'.repeat(depth(p))}${esc(p.name)}</td>
        <td>${p.parentId ? esc(proj(p.parentId)?.name || '') : '—'}</td><td>${n}</td>
        <td class="right"><button class="ghost small" data-act="proj-edit" data-id="${p.id}">Renomear</button>
        <button class="ghost small danger" data-act="proj-del" data-id="${p.id}">Excluir</button></td></tr>`;
    }).join('');
    const userRows = db.users.map((u) => `<div class="row-i" style="cursor:default">
        <span class="avatar" style="background:${u.color}">${esc(initials(u.name))}</span>
        <span class="grow">${esc(u.name)} ${u.id === db.meId ? '<span class="muted small">(você)</span>' : ''}</span>
        ${u.id === db.meId ? '' : `<button class="ghost small danger" data-act="user-del" data-id="${u.id}">Remover</button>`}
      </div>`).join('');
    return `<div class="page-title"><h1>Administração</h1></div>
      <section class="card"><h3>Projetos</h3>
        <div class="table-wrap" style="margin-bottom:12px"><table class="tbl small">
          <thead><tr><th>Chave</th><th>Nome</th><th>Pai</th><th>Tarefas</th><th></th></tr></thead>
          <tbody>${projRows}</tbody></table></div>
        <form class="form-inline" data-form="project">
          <input name="name" placeholder="Nome do projeto" required>
          <input name="key" placeholder="Chave (ex.: ERP)" maxlength="8" pattern="[A-Za-z][A-Za-z0-9]{1,7}" required style="width:130px">
          <select name="parentId"><option value="">Sem projeto pai</option>${projectOptions(null)}</select>
          <input name="description" placeholder="Descrição" style="flex:1;min-width:160px">
          <button class="primary" type="submit">Criar projeto</button>
        </form>
      </section>
      <div class="grid2" style="margin-top:14px">
        <section class="card"><h3>Pessoas</h3>
          <div class="rows">${userRows}</div>
          <form class="form-inline" data-form="user" style="margin-top:12px">
            <input name="name" placeholder="Nome da pessoa" required>
            <button class="primary" type="submit">Adicionar</button>
          </form>
        </section>
        <section class="card"><h3>Dados</h3>
          <p class="muted small">Tudo fica salvo neste navegador. Exporte um backup em JSON para mover ou guardar os dados.</p>
          <div class="inline">
            <button class="ghost" data-act="export">Exportar JSON</button>
            <label class="ghost" style="padding:6px 10px;border:1px solid var(--line);border-radius:8px;cursor:pointer">Importar JSON
              <input id="import-file" type="file" accept="application/json" hidden></label>
            <button class="ghost danger" data-act="reset">Restaurar exemplo</button>
          </div>
        </section>
      </div>`;
  }

  const VIEW_FN = {
    painel: viewPainel, lista: viewLista, board: viewBoard, backlog: viewBacklog, gantt: viewGantt,
    roadmap: viewRoadmap, wiki: viewWiki, relatorios: viewReports, admin: viewAdmin,
  };

  /* ==================== Modais ==================== */
  function issueModalHtml(i) {
    const p = proj(i.projectId);
    const kids = db.issues.filter((x) => x.parentId === i.id);
    const kidsDone = kids.filter((x) => !isOpen(x)).length;
    const rels = relationsOf(i);
    const times = db.time.filter((t) => t.issueId === i.id).sort((a, b) => b.date.localeCompare(a.date));
    const comments = db.comments.filter((c) => c.issueId === i.id);
    const acts = db.activity.filter((a) => a.issueId === i.id).slice(0, 25);
    const sprints = db.sprints.filter((s) => s.projectId === i.projectId);
    const versions = db.versions.filter((v) => v.projectId === i.projectId);
    const parents = db.issues.filter((x) => x.projectId === i.projectId && x.id !== i.id);
    const sel = (field, arr, cur, empty) => `<select data-field="${field}" data-id="${i.id}">${optHtml(arr, cur, empty)}</select>`;
    const rowRef = (o) => `<a data-act="open" data-id="${o.id}">${o.key}</a> ${esc(o.title)}`;
    const spent = spentOf(i.id);

    return `
      <div class="m-head">
        <span class="key">${i.key}</span>
        <span class="pill">${esc(i.type)}</span>
        <span class="pill st${slugIdx(i.status)}">${esc(i.status)}</span>
        <div class="grow"></div>
        <button class="ghost small" data-act="new-sub" data-id="${i.id}">+ Subtarefa</button>
        <button class="ghost small danger" data-act="delete-issue" data-id="${i.id}">Excluir</button>
        <button class="ghost small" data-act="close" title="Fechar (Esc)">✕</button>
      </div>
      <div class="m-body">
        <div class="m-main">
          <input class="title-input" data-field="title" data-id="${i.id}" value="${esc(i.title)}">
          <div class="crumb">${esc(p ? p.name : '')}${i.parentId && issue(i.parentId) ? ` · Pai: <a data-act="open" data-id="${i.parentId}">${issue(i.parentId).key}</a>` : ''}</div>

          <h4>Descrição</h4>
          <textarea data-field="description" data-id="${i.id}" rows="6" placeholder="Descreva a tarefa (Markdown suportado)">${esc(i.description)}</textarea>
          <div class="md">${md(i.description)}</div>

          <h4>Subtarefas (${kidsDone}/${kids.length})</h4>
          <div class="rows">${kids.map((k) => `<div class="row-i small">${rowRef(k)} <span class="pill st${slugIdx(k.status)}">${esc(k.status)}</span></div>`).join('') || '<p class="muted small">Nenhuma subtarefa.</p>'}</div>

          <h4>Relações (${rels.length})</h4>
          <div class="rows">${rels.map((r) => `<div class="row-i small">
              <span class="muted">${esc(r.label)}</span> ${rowRef(r.other)}
              ${r.removable ? `<button class="ghost small danger" data-act="rm-rel" data-id="${i.id}" data-idx="${r.idx}">remover</button>` : ''}
            </div>`).join('') || '<p class="muted small">Nenhuma relação.</p>'}</div>
          <div class="inline">
            <select id="rel-type">${Object.entries(REL).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}</select>
            <input id="rel-key" placeholder="Chave da tarefa, ex.: ${esc(p ? p.key : 'WEB')}-3">
            <button class="ghost" data-act="add-rel" data-id="${i.id}">Adicionar relação</button>
          </div>

          <h4>Tempo registrado · ${fmtH(spent)}</h4>
          ${times.length ? `<table class="tbl small"><tbody>${times.map((t) => `<tr>
              <td>${fmtDate(t.date)}</td><td>${esc(userName(t.userId))}</td><td>${fmtH(t.hours)}</td><td>${esc(t.comment)}</td>
              <td><button class="ghost small danger" data-act="rm-time" data-id="${i.id}" data-tid="${t.id}">×</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted small">Nenhum tempo registrado.</p>'}
          <div class="inline">
            <input id="t-h" type="number" step="0.25" min="0" placeholder="Horas" style="max-width:110px">
            <input id="t-d" type="date" value="${today()}" style="max-width:160px">
            <input id="t-c" placeholder="Comentário">
            <button class="ghost" data-act="add-time" data-id="${i.id}">Registrar tempo</button>
          </div>

          <h4>Comentários (${comments.length})</h4>
          ${comments.map((c) => `<div class="comment">
              <div class="muted small">${avatar(c.userId)} ${esc(userName(c.userId))} · ${timeAgo(c.at)}
                <button class="ghost small danger" data-act="rm-comment" data-id="${i.id}" data-cid="${c.id}">×</button></div>
              <div class="md">${md(c.text)}</div></div>`).join('')}
          <textarea id="c-text" rows="3" placeholder="Escreva um comentário (Markdown)" style="margin-top:8px"></textarea>
          <div style="margin-top:6px"><button class="primary" data-act="add-comment" data-id="${i.id}">Comentar</button></div>

          <h4>Histórico</h4>
          <ul class="feed small">${acts.map((a) => `<li><span class="muted">${timeAgo(a.at)} · ${esc(userName(a.userId))}</span> ${esc(a.text)}</li>`).join('') || '<li class="muted">—</li>'}</ul>
        </div>

        <aside class="m-side">
          <div class="field"><label>Tipo</label>${sel('type', TYPES.map((x) => [x, x]), i.type, null)}</div>
          <div class="field"><label>Status</label>${sel('status', STATUSES.map((x) => [x, x]), i.status, null)}</div>
          <div class="field"><label>Prioridade</label>${sel('priority', PRIORITIES.map((x) => [x, x]), i.priority, null)}</div>
          <div class="field"><label>Responsável</label>${sel('assigneeId', db.users.map((u) => [u.id, u.name]), i.assigneeId, 'Ninguém')}</div>
          <div class="field"><label>Sprint</label>${sel('sprintId', sprints.map((s) => [s.id, s.name]), i.sprintId || '', 'Backlog')}</div>
          <div class="field"><label>Versão</label>${sel('versionId', versions.map((v) => [v.id, v.name]), i.versionId || '', 'Nenhuma')}</div>
          <div class="field"><label>Tarefa pai</label>${sel('parentId', parents.map((x) => [x.id, `${x.key} ${x.title}`]), i.parentId || '', 'Nenhuma')}</div>
          <div class="field"><label>Rótulos (separados por vírgula)</label><input data-field="labels" data-id="${i.id}" value="${esc(i.labels.join(', '))}"></div>
          <div class="field-row">
            <div class="field"><label>Início</label><input type="date" data-field="start" data-id="${i.id}" value="${i.start}"></div>
            <div class="field"><label>Prazo</label><input type="date" data-field="due" data-id="${i.id}" value="${i.due}"></div>
          </div>
          <div class="field-row">
            <div class="field"><label>Estimativa (h)</label><input type="number" step="0.25" min="0" data-field="estimate" data-id="${i.id}" value="${i.estimate}"></div>
            <div class="field"><label>Pontos</label><input type="number" step="1" min="0" data-field="points" data-id="${i.id}" value="${i.points ?? ''}"></div>
          </div>
          <div class="field"><label>Progresso: ${i.done}%</label><input type="range" min="0" max="100" data-field="done" data-id="${i.id}" value="${i.done}"></div>
          <div class="muted small">Autor: ${esc(userName(i.reporterId))}<br>Criada em ${fmtDate(i.createdAt.slice(0, 10))}<br>Tempo gasto: ${fmtH(spent)}</div>
        </aside>
      </div>`;
  }

  function newIssueHtml(d) {
    const pid = d.projectId || (ui.project !== 'all' ? ui.project : db.projects[0] && db.projects[0].id);
    const sprints = db.sprints.filter((s) => s.projectId === pid && s.state !== 'closed');
    const versions = db.versions.filter((v) => v.projectId === pid);
    const parents = db.issues.filter((x) => x.projectId === pid);
    return `<form data-form="issue" class="form">
      <div class="m-head"><strong>Nova tarefa</strong><div class="grow"></div>
        <button type="button" class="ghost small" data-act="close">✕</button></div>
      <div class="form-grid">
        <div class="field"><label>Projeto</label><select name="projectId" data-newproj>${projectOptions(pid)}</select></div>
        <div class="field"><label>Tipo</label><select name="type">${optHtml(TYPES.map((x) => [x, x]), d.type || 'Tarefa', null)}</select></div>
        <div class="field full"><label>Título</label><input id="new-title" name="title" value="${esc(d.title || '')}" required></div>
        <div class="field full"><label>Descrição (Markdown)</label><textarea name="description" rows="4">${esc(d.description || '')}</textarea></div>
        <div class="field"><label>Prioridade</label><select name="priority">${optHtml(PRIORITIES.map((x) => [x, x]), d.priority || 'Normal', null)}</select></div>
        <div class="field"><label>Responsável</label><select name="assigneeId">${optHtml(db.users.map((u) => [u.id, u.name]), d.assigneeId || '', 'Ninguém')}</select></div>
        <div class="field"><label>Sprint</label><select name="sprintId">${optHtml(sprints.map((s) => [s.id, s.name]), d.sprintId || '', 'Backlog')}</select></div>
        <div class="field"><label>Versão</label><select name="versionId">${optHtml(versions.map((v) => [v.id, v.name]), d.versionId || '', 'Nenhuma')}</select></div>
        <div class="field"><label>Tarefa pai</label><select name="parentId">${optHtml(parents.map((x) => [x.id, `${x.key} ${x.title}`]), d.parentId || '', 'Nenhuma')}</select></div>
        <div class="field"><label>Rótulos</label><input name="labels" value="${esc(d.labels || '')}" placeholder="frontend, urgente"></div>
        <div class="field"><label>Início</label><input type="date" name="start" value="${d.start || ''}"></div>
        <div class="field"><label>Prazo</label><input type="date" name="due" value="${d.due || ''}"></div>
        <div class="field"><label>Estimativa (h)</label><input type="number" step="0.25" min="0" name="estimate"></div>
        <div class="field"><label>Pontos</label><input type="number" step="1" min="0" name="points"></div>
      </div>
      <div><button class="primary" type="submit">Criar tarefa</button></div>
    </form>`;
  }

  function paletteHtml() {
    return `<input id="pal-q" placeholder="Buscar tarefa por chave ou título… (Enter abre o primeiro)" autocomplete="off">
      <div id="pal-res" class="rows"></div>`;
  }
  function renderPalette(q) {
    const s = q.trim().toLowerCase();
    const res = db.issues.filter((i) => !s || `${i.key} ${i.title}`.toLowerCase().includes(s)).slice(0, 12);
    const box = $('#pal-res');
    if (!box) return;
    box.innerHTML = res.map((i) => `<div class="row-i" data-act="open" data-id="${i.id}">
        <span class="key">${i.key}</span><span class="grow ellipsis">${esc(i.title)}</span>
        <span class="pill st${slugIdx(i.status)}">${esc(i.status)}</span></div>`).join('')
      || '<p class="muted">Nada encontrado.</p>';
  }

  function renderModal() {
    const wrap = $('#modal');
    const box = $('#modal-box');
    const m = ui.modal;
    if (!m) { wrap.classList.remove('open'); box.innerHTML = ''; return; }
    if (m.type === 'issue') {
      const i = issue(m.id);
      if (!i) { ui.modal = null; return renderModal(); }
      box.className = 'modal wide';
      box.innerHTML = issueModalHtml(i);
    } else if (m.type === 'new') {
      box.className = 'modal';
      box.innerHTML = newIssueHtml(m.defaults || {});
      setTimeout(() => { const t = $('#new-title'); if (t) t.focus(); }, 0);
    } else if (m.type === 'palette') {
      box.className = 'modal palette';
      box.innerHTML = paletteHtml();
      renderPalette('');
      setTimeout(() => { const q = $('#pal-q'); if (q) q.focus(); }, 0);
    }
    wrap.classList.add('open');
  }
  function closeModal() { ui.modal = null; render(); }

  /* ==================== Render principal ==================== */
  function renderChrome() {
    $('#sel-project').innerHTML = `<option value="all" ${ui.project === 'all' ? 'selected' : ''}>Todos os projetos</option>` +
      flatProjects().map((p) => `<option value="${p.id}" ${p.id === ui.project ? 'selected' : ''}>${'— '.repeat(depth(p))}${esc(p.key)} · ${esc(p.name)}</option>`).join('');
    $('#sel-me').innerHTML = db.users.map((u) => `<option value="${u.id}" ${u.id === db.meId ? 'selected' : ''}>${esc(u.name)}</option>`).join('');
    $('#side').innerHTML = VIEWS.map(([v, l]) => `<button class="nav-item ${ui.view === v ? 'active' : ''}" data-act="view" data-view="${v}">${l}</button>`).join('');
  }
  function render() {
    const active = document.activeElement;
    const focusId = active && active.id;
    const caret = active && active.selectionStart;
    renderChrome();
    $('#main').innerHTML = (VIEW_FN[ui.view] || viewPainel)();
    renderModal();
    if (focusId) {
      const el = document.getElementById(focusId);
      if (el) {
        el.focus();
        if (caret != null && el.setSelectionRange) { try { el.setSelectionRange(caret, caret); } catch (_) { /* tipo sem seleção */ } }
      }
    }
  }

  /* ==================== Ações de formulário ==================== */
  function readForm(f) { return Object.fromEntries(new FormData(f).entries()); }
  function createIssueFromForm(d) {
    const title = (d.title || '').trim();
    if (!title) { alert('Informe um título.'); return false; }
    const p = proj(d.projectId);
    if (!p) { alert('Selecione um projeto.'); return false; }
    ui.modal = null;
    commit(() => {
      const i = addIssue(db, {
        projectId: p.id, type: d.type || 'Tarefa', title, description: d.description || '',
        priority: d.priority || 'Normal', assigneeId: d.assigneeId || '', reporterId: db.meId,
        sprintId: d.sprintId || null, versionId: d.versionId || null, parentId: d.parentId || null,
        start: d.start || '', due: d.due || '', estimate: num(d.estimate),
        points: d.points === '' || d.points == null ? null : num(d.points), labels: splitLabels(d.labels),
      });
      logAct(i, 'criou a tarefa');
    });
    return true;
  }
  function deleteProject(id) {
    const ids = db.issues.filter((i) => i.projectId === id).map((i) => i.id);
    removeIssues(ids);
    db.activity = db.activity.filter((a) => a.projectId !== id);
    db.sprints = db.sprints.filter((s) => s.projectId !== id);
    db.versions = db.versions.filter((v) => v.projectId !== id);
    db.wiki = db.wiki.filter((w) => w.projectId !== id);
    db.projects.forEach((p) => { if (p.parentId === id) p.parentId = null; });
    db.projects = db.projects.filter((p) => p.id !== id);
    if (ui.project === id) ui.project = 'all';
  }

  /* ==================== Eventos ==================== */
  document.addEventListener('click', (e) => {
    if (e.target.id === 'modal') { closeModal(); return; }
    if (e.target.closest('select, input, textarea, label')) return;
    const el = e.target.closest('[data-act]');
    if (!el) return;
    if (el.tagName === 'A') e.preventDefault();
    const act = el.dataset.act;
    const id = el.dataset.id;

    switch (act) {
      case 'view': ui.view = el.dataset.view; ui.modal = null; return render();
      case 'open': ui.modal = { type: 'issue', id }; return render();
      case 'open-key': {
        const i = db.issues.find((x) => x.key === el.dataset.key);
        if (i) { ui.modal = { type: 'issue', id: i.id }; render(); }
        return;
      }
      case 'close': return closeModal();
      case 'palette': ui.modal = { type: 'palette' }; return render();
      case 'new': ui.modal = { type: 'new', defaults: ui.project !== 'all' ? { projectId: ui.project } : {} }; return render();
      case 'new-sub': {
        const i = issue(id);
        ui.modal = { type: 'new', defaults: { projectId: i.projectId, parentId: i.id } };
        return render();
      }
      case 'select-project': ui.project = id; ui.boardSprint = 'active'; return render();
      case 'sort':
        if (ui.sortKey === el.dataset.key) ui.sortDir *= -1;
        else { ui.sortKey = el.dataset.key; ui.sortDir = 1; }
        return render();
      case 'clear-filters':
        Object.assign(ui, { q: '', fStatus: '', fPrio: '', fType: '', fAssignee: '', fSprint: '' });
        return render();
      case 'csv': return exportCsv();

      case 'delete-issue': {
        const i = issue(id);
        if (!i || !confirm(`Excluir ${i.key} "${i.title}"? Esta ação não pode ser desfeita.`)) return;
        ui.modal = null;
        return commit(() => removeIssues([id]));
      }
      case 'add-rel': {
        const i = issue(id);
        const type = $('#rel-type').value;
        const key = $('#rel-key').value.trim().toUpperCase();
        const t = db.issues.find((x) => x.key === key);
        if (!t) return alert('Tarefa não encontrada. Confira a chave (ex.: WEB-3).');
        if (t.id === i.id) return alert('Uma tarefa não pode se relacionar com ela mesma.');
        return commit(() => { i.relations.push({ type, targetId: t.id }); logAct(i, `${REL[type].label} ${t.key}`); });
      }
      case 'rm-rel': {
        const i = issue(id);
        return commit(() => { i.relations.splice(+el.dataset.idx, 1); });
      }
      case 'add-time': {
        const i = issue(id);
        const h = num($('#t-h').value);
        if (h <= 0) return alert('Informe a quantidade de horas.');
        const date = $('#t-d').value || today();
        const comment = $('#t-c').value.trim();
        return commit(() => {
          db.time.push({ id: uid(), issueId: i.id, userId: db.meId, hours: h, date, comment });
          logAct(i, `registrou ${fmtH(h)} de trabalho`);
        });
      }
      case 'rm-time':
        return commit(() => { db.time = db.time.filter((t) => t.id !== el.dataset.tid); });
      case 'add-comment': {
        const i = issue(id);
        const text = $('#c-text').value.trim();
        if (!text) return;
        return commit(() => {
          db.comments.push({ id: uid(), issueId: i.id, userId: db.meId, text, at: nowIso() });
          logAct(i, 'comentou');
        });
      }
      case 'rm-comment':
        return commit(() => { db.comments = db.comments.filter((c) => c.id !== el.dataset.cid); });

      case 'sprint-start': {
        const s = sprint(id);
        if (activeSprint(s.projectId)) return alert('Já existe uma sprint ativa neste projeto. Conclua-a antes.');
        return commit(() => { s.state = 'active'; });
      }
      case 'sprint-close': {
        const s = sprint(id);
        const unfinished = db.issues.filter((i) => i.sprintId === id && isOpen(i));
        if (unfinished.length && !confirm(`${unfinished.length} tarefa(s) abertas voltarão para o backlog. Concluir a sprint?`)) return;
        return commit(() => {
          unfinished.forEach((i) => { i.sprintId = null; logAct(i, `voltou ao backlog ao concluir ${s.name}`); });
          s.state = 'closed';
        });
      }
      case 'sprint-del': {
        const s = sprint(id);
        if (db.issues.some((i) => i.sprintId === id)) return alert('Mova as tarefas desta sprint antes de excluí-la.');
        if (!confirm('Excluir esta sprint?')) return;
        return commit(() => { db.sprints = db.sprints.filter((x) => x.id !== s.id); });
      }
      case 'version-del': {
        if (!confirm('Excluir esta versão? As tarefas continuam, sem versão.')) return;
        return commit(() => {
          db.issues.forEach((i) => { if (i.versionId === id) i.versionId = null; });
          db.versions = db.versions.filter((v) => v.id !== id);
        });
      }

      case 'wiki-select': ui.wikiId = id; return render();
      case 'wiki-new': {
        const pid = ui.project !== 'all' ? ui.project : (db.projects[0] && db.projects[0].id);
        if (!pid) return alert('Crie um projeto antes.');
        const pg = { id: uid(), projectId: pid, title: 'Nova página', body: '', updatedAt: nowIso() };
        return commit(() => { db.wiki.push(pg); ui.wikiId = pg.id; });
      }
      case 'wiki-del': {
        if (!confirm('Excluir esta página da wiki?')) return;
        return commit(() => { db.wiki = db.wiki.filter((w) => w.id !== id); ui.wikiId = null; });
      }

      case 'proj-edit': {
        const p = proj(id);
        const name = prompt('Novo nome do projeto:', p.name);
        if (name && name.trim()) commit(() => { p.name = name.trim(); });
        return;
      }
      case 'proj-del': {
        const p = proj(id);
        const n = db.issues.filter((i) => i.projectId === id).length;
        if (!confirm(`Excluir o projeto ${p.name} e suas ${n} tarefa(s), sprints e páginas?`)) return;
        return commit(() => deleteProject(id));
      }
      case 'user-del': {
        const u = user(id);
        if (!confirm(`Remover ${u.name}? As tarefas dela ficam sem responsável.`)) return;
        return commit(() => {
          db.issues.forEach((i) => { if (i.assigneeId === id) i.assigneeId = ''; });
          db.users = db.users.filter((x) => x.id !== id);
        });
      }
      case 'export': return exportJson();
      case 'reset':
        if (!confirm('Apagar tudo e restaurar os dados de exemplo?')) return;
        db = seed(); ui.project = 'all'; ui.modal = null; ui.wikiId = null;
        return commit();
    }
  });

  document.addEventListener('submit', (e) => {
    const f = e.target;
    const kind = f.dataset && f.dataset.form;
    if (!kind) return;
    e.preventDefault();
    const d = readForm(f);
    switch (kind) {
      case 'issue': createIssueFromForm(d); return;
      case 'sprint': {
        const name = (d.name || '').trim();
        if (!name) return;
        if (d.start > d.end) return alert('A data de início é posterior à data de fim.');
        return commit(() => db.sprints.push({ id: uid(), projectId: d.projectId, name, start: d.start, end: d.end, state: 'planned' }));
      }
      case 'version': {
        const name = (d.name || '').trim();
        if (!name) return;
        return commit(() => db.versions.push({ id: uid(), projectId: d.projectId, name, due: d.due || '', description: d.description || '' }));
      }
      case 'project': {
        const name = (d.name || '').trim();
        const key = (d.key || '').trim().toUpperCase();
        if (!name || !/^[A-Z][A-Z0-9]{1,7}$/.test(key)) return alert('Chave inválida: use de 2 a 8 letras ou números, começando por letra.');
        if (db.projects.some((p) => p.key === key)) return alert('Já existe um projeto com essa chave.');
        return commit(() => db.projects.push({ id: uid(), key, name, description: d.description || '', parentId: d.parentId || null, counter: 0 }));
      }
      case 'user': {
        const name = (d.name || '').trim();
        if (!name) return;
        return commit(() => db.users.push({ id: uid(), name, color: COLORS[db.users.length % COLORS.length] }));
      }
    }
  });

  document.addEventListener('change', (e) => {
    const el = e.target;
    const ds = el.dataset;
    if (ds.sel) {
      if (ds.sel === 'project') { ui.project = el.value; ui.boardSprint = 'active'; }
      if (ds.sel === 'me') { db.meId = el.value; save(); }
      if (ds.sel === 'board-sprint') ui.boardSprint = el.value;
      return render();
    }
    if (ds.filter) { ui[ds.filter] = el.value; return render(); }
    if (ds.field) {
      const i = issue(ds.id || (ui.modal && ui.modal.id));
      if (i) commit(() => applyField(i, ds.field, el.value));
      return;
    }
    if (ds.move !== undefined) {
      const i = issue(ds.move);
      if (i) commit(() => { i.sprintId = el.value || null; logAct(i, el.value ? `adicionou à ${sprint(el.value).name}` : 'removeu da sprint'); });
      return;
    }
    if (ds.newproj !== undefined) {
      const cur = readForm(el.form);
      ui.modal.defaults = { ...cur, projectId: el.value, sprintId: '', versionId: '', parentId: '' };
      return renderModal();
    }
    if (ds.wtitle) {
      const pg = db.wiki.find((w) => w.id === ds.wtitle);
      if (pg) commit(() => { pg.title = el.value.trim() || pg.title; pg.updatedAt = nowIso(); });
      return;
    }
    if (ds.wproj) {
      const pg = db.wiki.find((w) => w.id === ds.wproj);
      if (pg) commit(() => { pg.projectId = el.value; });
      return;
    }
    if (ds.rep) { ui.repSprint = el.value; return render(); }
    if (el.id === 'import-file' && el.files && el.files[0]) {
      el.files[0].text().then((t) => {
        const d = JSON.parse(t);
        if (!Array.isArray(d.projects) || !Array.isArray(d.issues)) throw new Error('formato');
        db = d; ui.project = 'all'; ui.modal = null;
        commit();
        alert('Dados importados.');
      }).catch(() => alert('Arquivo inválido. Use um backup JSON exportado pelo Atlas.'));
    }
  });

  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset.wbody !== undefined) {
      const pg = db.wiki.find((w) => w.id === el.dataset.wbody);
      if (pg) {
        pg.body = el.value;
        pg.updatedAt = nowIso();
        save();
        const prev = $('#wiki-prev');
        if (prev) prev.innerHTML = md(pg.body);
      }
      return;
    }
    if (el.id === 'pal-q') return renderPalette(el.value);
    if (el.id === 'f-q') { ui.q = el.value; return render(); }
  });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      ui.modal = { type: 'palette' };
      return render();
    }
    if (e.key === 'Escape' && ui.modal) { closeModal(); return; }
    if (e.key === 'Enter' && e.target.id === 'pal-q') {
      const first = $('#pal-res [data-id]');
      if (first) first.click();
      return;
    }
    if (ui.modal || e.target.closest('input, textarea, select') || e.ctrlKey || e.metaKey) return;
    if (e.key === 'c') {
      e.preventDefault();
      ui.modal = { type: 'new', defaults: ui.project !== 'all' ? { projectId: ui.project } : {} };
      render();
    } else if (e.key === '/') {
      e.preventDefault();
      if (ui.view === 'lista') { const q = $('#f-q'); if (q) q.focus(); }
      else { ui.modal = { type: 'palette' }; render(); }
    }
  });

  // Arrastar e soltar (board, backlog, sprints)
  document.addEventListener('dragstart', (e) => {
    const el = e.target.closest('[data-drag]');
    if (!el) return;
    e.dataTransfer.setData('text/plain', el.dataset.drag);
    e.dataTransfer.effectAllowed = 'move';
    el.classList.add('dragging');
  });
  document.addEventListener('dragend', () => {
    document.querySelectorAll('.dragging, .drop-over').forEach((n) => n.classList.remove('dragging', 'drop-over'));
  });
  document.addEventListener('dragover', (e) => {
    const z = e.target.closest('[data-drop-status], [data-drop-sprint]');
    if (!z) return;
    e.preventDefault();
    z.classList.add('drop-over');
  });
  document.addEventListener('dragleave', (e) => {
    const z = e.target.closest && e.target.closest('.drop-over');
    if (z && !z.contains(e.relatedTarget)) z.classList.remove('drop-over');
  });
  document.addEventListener('drop', (e) => {
    const z = e.target.closest('[data-drop-status], [data-drop-sprint]');
    if (!z) return;
    e.preventDefault();
    z.classList.remove('drop-over');
    const i = issue(e.dataTransfer.getData('text/plain'));
    if (!i) return;
    if (z.dataset.dropStatus !== undefined) {
      if (i.status !== z.dataset.dropStatus) commit(() => setStatus(i, z.dataset.dropStatus));
      return;
    }
    if (z.dataset.dropSprint !== undefined) {
      const sid = z.dataset.dropSprint || null;
      if (sid && sprint(sid).projectId !== i.projectId) return alert('A sprint pertence a outro projeto.');
      if (sid === i.sprintId) return;
      commit(() => { i.sprintId = sid; logAct(i, sid ? `adicionou à ${sprint(sid).name}` : 'voltou ao backlog'); });
    }
  });

  /* ==================== Exportações ==================== */
  function download(name, mime, content) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: mime }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  }
  function exportCsv() {
    const f = SORTERS[ui.sortKey] || SORTERS.number;
    const list = filteredIssues().sort((a, b) => f(a, b) * ui.sortDir);
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['Chave', 'Tipo', 'Título', 'Status', 'Prioridade', 'Responsável', 'Início', 'Prazo', 'Progresso', 'Horas', 'Pontos', 'Rótulos'];
    const lines = list.map((i) => [i.key, i.type, i.title, i.status, i.priority, userName(i.assigneeId), i.start, i.due, i.done + '%', spentOf(i.id), i.points ?? '', i.labels.join(' ')].map(q).join(';'));
    download('atlas-tarefas.csv', 'text/csv;charset=utf-8', '﻿' + [head.map(q).join(';'), ...lines].join('\n'));
  }
  function exportJson() {
    download(`atlas-backup-${today()}.json`, 'application/json', JSON.stringify(db, null, 2));
  }

  /* ==================== Início ==================== */
  db = load();
  if (!proj(ui.project) && ui.project !== 'all') ui.project = 'all';
  render();
})();
