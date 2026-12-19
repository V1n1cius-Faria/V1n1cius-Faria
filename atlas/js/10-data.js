'use strict';
/* Atlas · 10 dados: estado, exemplo, validação ao carregar, gravação, desfazer, índices e regras de negócio. */

let db = null;
let IX = null; // índices derivados; são descartados a cada alteração
const undoStack = [];
const redoStack = []; // passos desfeitos que podem voltar com o refazer
let pendingRaw = null; // dados ilegíveis sem cópia: enquanto existirem, nada é gravado por cima deles
const ui = {
  project: 'all', view: 'painel', q: '', fStatus: '', fPrio: '', fType: '', fAssignee: '', fSprint: '',
  sortKey: 'number', sortDir: 1, boardSprint: 'active', repSprint: '', wikiId: null,
  modal: null, page: 1, sel: new Set(), drafts: {}, timeFrom: '', timeTo: '', timeGroup: 'pessoa',
  calMonth: '', recovered: null, adminProj: '',
};

function blankIssue(over) {
  return Object.assign({
    id: uid(), key: '', number: 0, projectId: '', type: 'Tarefa', title: '', description: '',
    status: 'Novo', priority: 'Normal', assigneeId: '', reporterId: null, labels: [],
    start: '', due: '', estimate: 0, points: null, done: 0,
    parentId: null, sprintId: null, versionId: null, relations: [], custom: {},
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

/* Exemplo inicial. Usado na primeira abertura e em "Apagar tudo e carregar exemplo". */
function seed() {
  const t = today();
  const d = {
    meId: 'u1',
    users: [
      { id: 'u1', name: 'Você', color: COLORS[0], active: true },
      { id: 'u2', name: 'Ana Souza', color: COLORS[1], active: true },
      { id: 'u3', name: 'Bruno Lima', color: COLORS[2], active: true },
      { id: 'u4', name: 'Carla Dias', color: COLORS[3], active: true },
    ],
    projects: [
      { id: 'p1', key: 'WEB', name: 'Site institucional', description: 'Redesenho do site', parentId: null, counter: 0 },
      { id: 'p2', key: 'APP', name: 'Aplicativo mobile', description: 'Primeira versão do app', parentId: null, counter: 0 },
      { id: 'p3', key: 'API', name: 'Backend / API', description: 'Serviços usados pelo app', parentId: 'p2', counter: 0 },
    ],
    issues: [], sprints: [], versions: [], time: [], comments: [], activity: [], wiki: [], queries: [],
    fields: [{ id: 'f1', projectId: 'p1', name: 'Segmento', type: 'list', options: ['Interno', 'Clientes', 'Parceiros'] }],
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
  hero.custom = { f1: 'Clientes' };
  bug.relations.push({ type: 'relates', targetId: hero.id });

  d.time.push({ id: uid(), issueId: hero.id, userId: 'u3', hours: 4, date: t, comment: 'Vídeo do hero' });
  d.time.push({ id: uid(), issueId: api.id, userId: 'u3', hours: 2.5, date: addDays(t, -1), comment: 'Modelagem do token' });
  d.comments.push({ id: uid(), issueId: hero.id, userId: 'u2', text: 'Precisamos validar o CTA com o time de marketing antes de fechar.', at: nowIso() });
  d.activity.push({ id: uid(), issueId: hero.id, projectId: 'p1', userId: 'u3', text: 'alterou o progresso para 60%', at: nowIso() });
  d.wiki.push({ id: 'w1', projectId: 'p1', title: 'Bem-vindo', body: '# Wiki do projeto\n\nUse esta área para guias, decisões e documentação.\n\n- Use **negrito** e *itálico*\n- Links: [exemplo](https://example.com)\n- Blocos de código com três crases', updatedAt: nowIso() });
  return d;
}

/* ---------- Validação ao carregar ----------
   Backups parciais ou editados à mão não podem quebrar a tela. Ids fora do padrão seguro são trocados
   por ids novos, e todas as referências são trocadas juntas, para nada ficar apontando para o nada. */
/* Dia do calendário no formato AAAA-MM-DD que existe: 30/02 e 29/02 de ano comum não existem, e ano com 5 dígitos não é aceito */
const isDay = (s) => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  if (m < 1 || m > 12) return false;
  const bissexto = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  return d >= 1 && d <= [31, bissexto ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
};
const isIso = (s) => typeof s === 'string' && !Number.isNaN(Date.parse(s));
/* Valor preenchido que não é um dia que existe (vazio não conta): data inexistente ou formato errado */
const dataInvalida = (s) => s != null && s !== '' && !isDay(s);
/* Ajustes e recusas da última validação (normalizeDb). Ajustes são frases para o aviso ao carregar ou importar;
   recusas são os motivos pelos quais a importação não aceitou o arquivo. */
let avisosDados = [];
let recusasDados = [];
/* Até três frases numa mensagem só; o resto vira "e mais N" */
const resumoAvisos = (lista) => lista.slice(0, 3).join('; ') + (lista.length > 3 ? `; e mais ${lista.length - 3}` : '') + '.';
const oneOf = (v, list, dflt) => (list.includes(v) ? v : dflt);
/* Contador de chaves: inteiro de 0 a 1e12. Acima disso (JSON editado à mão), +1 deixaria de mudar o número,
   e a desambiguação de chaves repetidas poderia não terminar. */
const KEY_COUNTER_MAX = 1e12;
const counterOf = (v) => Math.min(KEY_COUNTER_MAX, Math.max(0, Math.floor(Number(v)) || 0));
/* Validação. Carregamento (importando = false): corrige o que não pode ficar e anota em avisosDados.
   Importação (importando = true): também recusa o arquivo quando a correção seria escolher uma data no lugar de outra
   (sprint com data que não existe, início depois do fim ou do prazo): o motivo vai para recusasDados e devolve null. */
function normalizeDb(raw, importando = false) {
  avisosDados = [];
  recusasDados = [];
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.projects) || !Array.isArray(raw.issues)) return null;
  const remap = new Map();
  const sid = (v) => { // nomes herdados de Object.prototype (constructor, __proto__) também ganham id novo: senão leriam o protótipo
    if (typeof v !== 'string' || !v || (SAFE_ID.test(v) && !(v in Object.prototype))) return v;
    if (!remap.has(v)) remap.set(v, uid());
    return remap.get(v);
  };
  const rows = (v) => {
    const seen = new Set();
    return (Array.isArray(v) ? v : [])
      .filter((x) => x && typeof x === 'object' && typeof x.id === 'string')
      .map((x) => ({ ...x, id: sid(x.id) }))
      .filter((x) => (seen.has(x.id) ? false : seen.add(x.id)));
  };
  const d = {};
  d.users = rows(raw.users).map((u, k) => ({
    id: u.id, name: (typeof u.name === 'string' && u.name ? u.name : 'Sem nome').slice(0, 80), // nome que não é texto (ex.: objeto) vira "Sem nome", não "[object Object]"
    color: typeof u.color === 'string' && /^#[0-9a-f]{6}$/i.test(u.color) ? u.color : COLORS[k % COLORS.length],
    active: u.active !== false,
  }));
  if (!d.users.length) d.users.push({ id: uid(), name: 'Você', color: COLORS[0], active: true });
  const uids = new Set(d.users.map((u) => u.id));
  const me = sid(raw.meId);
  d.meId = uids.has(me) ? me : (d.users.find((u) => u.active) || d.users[0]).id;

  const rawProj = new Map(rows(raw.projects).map((p) => [p.id, p]));
  const usedKeys = new Set();
  d.projects = [...rawProj.values()].map((p, k) => {
    let key = String(p.key || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!/^[A-Z][A-Z0-9]{1,7}$/.test(key) || usedKeys.has(key)) key = `P${k + 1}`;
    while (usedKeys.has(key)) key += 'X';
    usedKeys.add(key);
    const parent = sid(p.parentId);
    return {
      id: p.id, key, name: String(p.name || p.key || 'Projeto').slice(0, 80),
      description: String(p.description || ''),
      parentId: rawProj.has(parent) && parent !== p.id ? parent : null,
      counter: counterOf(p.counter),
    };
  });
  const pmap = new Map(d.projects.map((p) => [p.id, p]));
  d.projects.forEach((p) => { // quebra ciclos de projeto pai
    const seen = new Set([p.id]);
    for (let cur = pmap.get(p.parentId); cur; cur = pmap.get(cur.parentId)) {
      if (seen.has(cur.id)) { p.parentId = null; break; }
      seen.add(cur.id);
    }
  });
  const pids = new Set(d.projects.map((p) => p.id));
  const firstProj = d.projects.length ? d.projects[0].id : null;
  // sem nenhum projeto, as tarefas e o resto não teriam onde ficar: o backup é recusado em vez de descartar tudo em silêncio
  if (!firstProj && ['issues', 'sprints', 'versions', 'fields', 'wiki'].some((k) => rows(raw[k]).length)) return null;
  const pref = (v) => { const x = sid(v); return pids.has(x) ? x : firstProj; };

  d.sprints = firstProj ? rows(raw.sprints).map((s) => {
    const nome = String(s.name || 'Sprint').slice(0, 80);
    // ao carregar, data vazia ou que não existe deixa a sprint sem essa data, com aviso, como a tarefa fica sem prazo. Nunca entra a data de hoje.
    // Na importação, data que não existe ou ausente recusa o arquivo; '' é aceito, porque é assim que a exportação grava uma sprint sem data.
    const dataSprint = (v, campo) => {
      if (isDay(v)) return v;
      const vazia = v == null || v === '';
      if (importando) {
        if (v === '') return '';
        recusasDados.push(vazia ? `sprint "${nome}": ${campo} vazio` : `sprint "${nome}": ${campo} "${v}" não existe no calendário`);
      }
      else avisosDados.push(vazia ? `sprint "${nome}": ${campo} vazio; ficou sem data de ${campo}` : `sprint "${nome}": ${campo} "${v}" não existe; ficou sem data de ${campo}`);
      return '';
    };
    if (dataInvalida(s.closedOn)) avisosDados.push(`sprint "${nome}": data de conclusão "${s.closedOn}" não existe; ficou sem data`);
    const inicio = dataSprint(s.start, 'início');
    const fim = dataSprint(s.end, 'fim');
    // início depois do fim: só com as duas datas no arquivo, e a mensagem mostra essas datas. A importação recusa o arquivo;
    // ao carregar, a sprint fica como está, com aviso
    if (isDay(s.start) && isDay(s.end) && s.start > s.end) {
      const par = `início ${fmtDate(s.start)} é depois do fim ${fmtDate(s.end)}`;
      if (importando) recusasDados.push(`sprint "${nome}": ${par}`);
      else avisosDados.push(`sprint "${nome}": ${par}; ficou como está`);
    }
    return {
      id: s.id, projectId: pref(s.projectId), name: nome, start: inicio, end: fim,
      state: oneOf(s.state, ['planned', 'active', 'closed'], 'planned'),
      carried: Array.isArray(s.carried) ? s.carried.map((x) => sid(x)).filter(Boolean).slice(0, 500) : [], // tarefas abertas que saíram ao concluir a sprint
      closedOn: isDay(s.closedOn) ? s.closedOn : null,
    };
  }) : [];
  const activeByProj = new Set();
  d.sprints.forEach((s) => { // no máximo uma sprint ativa por projeto
    if (s.state !== 'active') return;
    if (activeByProj.has(s.projectId)) s.state = 'planned'; else activeByProj.add(s.projectId);
  });
  d.versions = firstProj ? rows(raw.versions).map((v) => {
    const nome = String(v.name || 'Versão').slice(0, 80);
    if (dataInvalida(v.due)) avisosDados.push(`versão "${nome}": prazo "${v.due}" não existe; ficou sem prazo`);
    return { id: v.id, projectId: pref(v.projectId), name: nome, due: isDay(v.due) ? v.due : '', description: String(v.description || '') };
  }) : [];
  const sids = new Set(d.sprints.map((s) => s.id));
  const vids = new Set(d.versions.map((v) => v.id));

  d.fields = firstProj ? rows(raw.fields).map((f) => ({
    id: f.id, projectId: pref(f.projectId), name: String(f.name || 'Campo').slice(0, 60),
    type: oneOf(f.type, Object.keys(FIELD_TYPES), 'text'),
    options: Array.isArray(f.options) ? [...new Set(f.options.map((o) => String(o).trim()).filter(Boolean))].slice(0, 50) : [],
  })) : [];
  const fieldMap = new Map(d.fields.map((f) => [f.id, f]));
  const cleanCustom = (c, pid, rotulo) => {
    const out = {};
    if (!c || typeof c !== 'object') return out;
    Object.entries(c).forEach(([k, v]) => {
      const fid = sid(k);
      const f = fieldMap.get(fid);
      if (!f || f.projectId !== pid) return;
      if (f.type === 'date' && dataInvalida(v)) avisosDados.push(`tarefa ${rotulo}: campo "${f.name}" tinha a data "${v}", que não existe; ficou vazio`);
      const val = coerceCf(f, v);
      if (val !== '') out[fid] = val;
    });
    return out;
  };

  const rawIssues = new Map(rows(raw.issues).map((i) => [i.id, i]));
  d.issues = firstProj ? [...rawIssues.values()].map((i) => Object.assign(blankIssue({}), {
    id: i.id,
    key: String(i.key || 'TAR').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24) || 'TAR',
    number: counterOf(i.number),
    projectId: pref(i.projectId),
    type: oneOf(i.type, TYPES, 'Tarefa'), title: String(i.title || 'Sem título').slice(0, 300), description: String(i.description || ''),
    status: oneOf(i.status, STATUSES, 'Novo'), priority: oneOf(i.priority, PRIORITIES, 'Normal'),
    assigneeId: uids.has(sid(i.assigneeId)) ? sid(i.assigneeId) : '',
    reporterId: uids.has(sid(i.reporterId)) ? sid(i.reporterId) : null,
    labels: Array.isArray(i.labels) ? i.labels.map(String).filter(Boolean).slice(0, 20) : [],
    start: isDay(i.start) ? i.start : '', due: isDay(i.due) ? i.due : '',
    estimate: Math.max(0, num(i.estimate)),
    points: i.points == null || i.points === '' ? null : Math.max(0, num(i.points)),
    done: clamp(Math.round(num(i.done)), 0, 100),
    sprintId: sids.has(sid(i.sprintId)) ? sid(i.sprintId) : null,
    versionId: vids.has(sid(i.versionId)) ? sid(i.versionId) : null,
    relations: Array.isArray(i.relations)
      ? i.relations.filter((r) => r && REL[r.type] && typeof r.targetId === 'string')
        .map((r) => ({ type: r.type, targetId: sid(r.targetId) })) : [],
    createdAt: isIso(i.createdAt) ? i.createdAt : nowIso(), updatedAt: isIso(i.updatedAt) ? i.updatedAt : nowIso(),
    closedAt: isIso(i.closedAt) ? i.closedAt : null,
  })) : [];
  // data que não existe fica sem data, com aviso. Início depois do prazo (o diálogo da tarefa também recusa): na importação
  // o arquivo é recusado, porque não há como saber qual data está certa; ao carregar, as datas são mantidas, com aviso
  d.issues.forEach((i) => {
    const r = rawIssues.get(i.id);
    if (dataInvalida(r.start)) avisosDados.push(`tarefa ${i.key}: início "${r.start}" não existe; ficou sem data`);
    if (dataInvalida(r.due)) avisosDados.push(`tarefa ${i.key}: prazo "${r.due}" não existe; ficou sem data`);
    if (!i.start || !i.due || i.start <= i.due) return;
    const par = `início ${fmtDate(i.start)} é depois do prazo ${fmtDate(i.due)}`;
    if (importando) recusasDados.push(`tarefa ${i.key}: ${par}`);
    else avisosDados.push(`tarefa ${i.key}: ${par} (fora do Gantt até corrigir)`);
  });
  d.issues.forEach((i) => {
    i.custom = cleanCustom(rawIssues.get(i.id).custom, i.projectId, i.key);
    if (i.status === 'Concluído') i.done = 100; // concluída é 100%: corrige dados salvos antes dessa regra (ex.: 99%)
  });
  // sprint e versão só valem para tarefas do mesmo projeto (um vínculo entre projetos pode vir de dados antigos)
  const sprintProj = new Map(d.sprints.map((s) => [s.id, s.projectId]));
  const versionProj = new Map(d.versions.map((v) => [v.id, v.projectId]));
  d.issues.forEach((i) => {
    if (i.sprintId && sprintProj.get(i.sprintId) !== i.projectId) i.sprintId = null;
    if (i.versionId && versionProj.get(i.versionId) !== i.projectId) i.versionId = null;
  });
  const iids = new Set(d.issues.map((i) => i.id));
  const imap = new Map(d.issues.map((i) => [i.id, i]));
  d.issues.forEach((i) => {
    const r = rawIssues.get(i.id);
    const parent = sid(r.parentId);
    const tarefaPai = imap.get(parent); // tarefa pai do mesmo projeto: vínculo entre projetos (dado antigo) vira "sem pai"
    i.parentId = tarefaPai && parent !== i.id && tarefaPai.projectId === i.projectId ? parent : null;
    i.relations = i.relations.filter((x) => iids.has(x.targetId) && x.targetId !== i.id);
    // sem relações duplicadas (mesmo tipo e mesmo alvo)
    const seenRel = new Set();
    i.relations = i.relations.filter((x) => { const k = x.type + '|' + x.targetId; if (seenRel.has(k)) return false; seenRel.add(k); return true; });
  });
  d.issues.forEach((i) => { // quebra ciclos de tarefa pai (A pai de B pai de A)
    const seen = new Set([i.id]);
    for (let cur = imap.get(i.parentId); cur; cur = imap.get(cur.parentId)) {
      if (seen.has(cur.id)) { i.parentId = null; break; }
      seen.add(cur.id);
    }
  });
  const usedIssueKeys = new Set();
  d.issues.forEach((i) => { // chave repetida (backup editado) vira uma chave nova do projeto
    if (usedIssueKeys.has(i.key)) {
      const p = pmap.get(i.projectId);
      do { p.counter += 1; i.key = `${p.key}-${p.counter}`; } while (usedIssueKeys.has(i.key)); // nunca repete uma chave já usada
      i.number = p.counter;
    }
    usedIssueKeys.add(i.key);
  });
  d.projects.forEach((p) => { // o próximo número de chave nunca repete uma existente
    p.counter = d.issues.reduce((m, i) => (i.projectId === p.id ? Math.max(m, i.number) : m), p.counter);
  });
  d.time = rows(raw.time).filter((t) => iids.has(sid(t.issueId))).map((t) => {
    if (dataInvalida(t.date)) avisosDados.push(`lançamento de horas em ${imap.get(sid(t.issueId)).key}: data "${t.date}" não existe; ficou sem data`);
    return {
      id: t.id, issueId: sid(t.issueId), userId: uids.has(sid(t.userId)) ? sid(t.userId) : d.meId,
      hours: Math.max(0, num(t.hours)), date: isDay(t.date) ? t.date : (dataInvalida(t.date) ? '' : today()), comment: String(t.comment || '').slice(0, 500),
    };
  });
  d.comments = rows(raw.comments).filter((c) => iids.has(sid(c.issueId))).map((c) => ({
    id: c.id, issueId: sid(c.issueId), userId: uids.has(sid(c.userId)) ? sid(c.userId) : d.meId,
    text: String(c.text || ''), at: isIso(c.at) ? c.at : nowIso(),
  }));
  d.activity = rows(raw.activity).filter((a) => isIso(a.at)).slice(0, 500).map((a) => ({
    id: a.id, issueId: iids.has(sid(a.issueId)) ? sid(a.issueId) : null, projectId: pref(a.projectId),
    userId: uids.has(sid(a.userId)) ? sid(a.userId) : d.meId, text: String(a.text || ''), at: a.at,
  }));
  d.wiki = firstProj ? rows(raw.wiki).map((w) => ({
    id: w.id, projectId: pref(w.projectId), title: String(w.title || 'Sem título').slice(0, 120),
    body: String(w.body || ''), updatedAt: isIso(w.updatedAt) ? w.updatedAt : nowIso(),
  })) : [];
  d.queries = rows(raw.queries).map((q) => ({
    id: q.id, name: String(q.name || 'Filtro').slice(0, 60), project: pids.has(sid(q.project)) ? sid(q.project) : 'all',
    q: String(q.q || ''), fStatus: oneOf(q.fStatus, STATUSES, ''), fPrio: oneOf(q.fPrio, PRIORITIES, ''),
    fType: oneOf(q.fType, TYPES, ''), fAssignee: String(q.fAssignee || ''), fSprint: String(q.fSprint || ''),
    sortKey: String(q.sortKey || 'number'), sortDir: q.sortDir === -1 ? -1 : 1,
  }));
  if (recusasDados.length) return null; // importação recusada: nada é alterado (o motivo está em recusasDados)
  return d;
}

/* Carrega os dados. Se o conteúdo salvo estiver ilegível, ele é guardado em outra chave antes de qualquer gravação. */
function load() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch (_) {
    return { db: seed(), recovered: null, unavailable: true };
  }
  if (raw == null) {
    const s = seed();
    persist(s);
    return { db: s, recovered: null };
  }
  let d = null;
  try { d = normalizeDb(JSON.parse(raw)); } catch (_) { d = null; }
  if (d) return { db: d, recovered: null, avisos: avisosDados };
  const bk = backupUnreadable(raw);
  if (!bk) { // sem espaço para a cópia: não grava o exemplo por cima do conteúdo original
    pendingRaw = raw;
    return { db: seed(), recovered: null, blocked: true };
  }
  const s = seed();
  persist(s);
  return { db: s, recovered: bk };
}
/* Copia o conteúdo ilegível para uma chave de backup. Devolve a chave, ou null se não houver espaço. */
function backupUnreadable(raw) {
  // a mesma cópia já existe (a página recarregou antes de a chave principal ser salva): reaproveita, não cria outra
  try {
    for (let k = 0; k < localStorage.length; k++) {
      const key = localStorage.key(k);
      if (key && key.startsWith(`${KEY_BACKUP}-`) && localStorage.getItem(key) === raw) return key;
    }
  } catch (_) { /* segue e tenta criar a cópia */ }
  const bk =`${KEY_BACKUP}-${localDay(nowIso()).replace(/-/g, '')}-${Math.floor(Math.random() * 1e6)}`;
  try { localStorage.setItem(bk, raw); return bk; } catch (_) { return null; }
}
function persist(data) {
  if (pendingRaw != null) { // dados ilegíveis ainda sem cópia: copia antes de gravar por cima
    const bk = backupUnreadable(pendingRaw);
    if (!bk) {
      avisarFalhaAoSalvar('Não foi possível salvar: não há espaço para copiar os dados ilegíveis. Libere espaço e recarregue a página.');
      return false;
    }
    pendingRaw = null;
    notify('Os dados ilegíveis foram copiados para Administração antes de salvar.');
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch (_) {
    avisarFalhaAoSalvar('Não foi possível salvar: o armazenamento do navegador está cheio ou indisponível. Exporte um backup em JSON e apague dados antigos (por exemplo, páginas da wiki).');
    return false;
  }
}
/* Cada gravação que falha avisa de novo, mas o mesmo aviso não se empilha enquanto ainda está na tela */
function avisarFalhaAoSalvar(msg) {
  const box = $('#toasts');
  if (box && [...box.children].some((el) => el.textContent === msg)) return;
  warn(msg);
}
function save() { IX = null; return persist(db); }

/* Desfazer e refazer: guardam uma cópia antes de cada alteração de dados (até 25 passos de cada lado).
   Uma alteração nova apaga o que estava para refazer. */
const PASSOS_DESFAZER = 25;
function empilhar(pilha, passo) {
  pilha.push(passo);
  if (pilha.length > PASSOS_DESFAZER) pilha.shift();
}
function snapshot(label) {
  empilhar(undoStack, { label, json: JSON.stringify(db) });
  redoStack.length = 0;
  removerAvisosDesfazer(); // o aviso descreve a última alteração: uma nova, mesmo sem Desfazer, o deixaria falso
}
/* Outra aba gravou: os passos desta aba não valem mais, porque levariam a um estado de antes da gravação dela */
function esquecerDesfazer() {
  undoStack.length = 0;
  redoStack.length = 0;
  removerAvisosDesfazer();
}
function undo() {
  const s = undoStack.pop();
  if (!s) return notify('Nada para desfazer.');
  empilhar(redoStack, { label: s.label, json: JSON.stringify(db) });
  db = JSON.parse(s.json);
  removerAvisosDesfazer();
  save();
  render();
  notify(`Desfeito: ${s.label}.`);
}
function redo() {
  const s = redoStack.pop();
  if (!s) return notify('Nada para refazer.');
  empilhar(undoStack, { label: s.label, json: JSON.stringify(db) });
  db = JSON.parse(s.json);
  removerAvisosDesfazer();
  save();
  render();
  notify(`Refeito: ${s.label}.`);
}
/* Aplica uma alteração e grava. `label` vai para o desfazer; `undoable` mostra o aviso com o botão Desfazer.
   `remocao`: a alteração tirou algo da tela. Se isso fez o foco se perder, ele vai para o Desfazer, e não para o começo da lista. */
function commit(fn, label = 'alteração', undoable = false, remocao = false) {
  IX = null;
  if (fn) { snapshot(label); fn(); }
  const salvou = save();
  render();
  if (undoable && salvou) {
    toast(`${label.charAt(0).toUpperCase() + label.slice(1)}.`, { action: { label: 'Desfazer', run: undo }, desfazer: true });
    const ativo = document.activeElement;
    if (remocao && (!ativo || ativo === document.body || ativo === $('#main'))) {
      const botao = $('#toasts [data-desfazer] button');
      if (botao) botao.focus();
    }
  }
}
function logAct(i, text) {
  db.activity.unshift({ id: uid(), issueId: i.id, projectId: i.projectId, userId: db.meId, text, at: nowIso() });
  db.activity.length = Math.min(db.activity.length, 500);
}

/* ---------- Índices (recalculados depois de cada alteração) ---------- */
const pushTo = (m, k, v) => { const a = m.get(k); if (a) a.push(v); else m.set(k, [v]); };
function idx() {
  if (IX) return IX;
  const ix = {
    issue: new Map(), user: new Map(), proj: new Map(), sprint: new Map(), time: new Map(), spent: new Map(),
    comments: new Map(), children: new Map(), activity: new Map(), relIn: new Map(),
  };
  db.users.forEach((u) => ix.user.set(u.id, u));
  db.projects.forEach((p) => ix.proj.set(p.id, p));
  db.sprints.forEach((s) => ix.sprint.set(s.id, s));
  db.issues.forEach((i) => { ix.issue.set(i.id, i); if (i.parentId) pushTo(ix.children, i.parentId, i); });
  db.time.forEach((t) => { ix.spent.set(t.issueId, (ix.spent.get(t.issueId) || 0) + t.hours); pushTo(ix.time, t.issueId, t); });
  db.comments.forEach((c) => pushTo(ix.comments, c.issueId, c));
  db.activity.forEach((a) => { if (a.issueId) pushTo(ix.activity, a.issueId, a); });
  db.issues.forEach((i) => i.relations.forEach((r) => pushTo(ix.relIn, r.targetId, { from: i, type: r.type })));
  IX = ix;
  return ix;
}

/* ---------- Consultas ---------- */
const proj = (id) => idx().proj.get(id);
const user = (id) => idx().user.get(id);
const issue = (id) => idx().issue.get(id);
const sprint = (id) => idx().sprint.get(id);
const userName = (id) => { const u = user(id); return u ? u.name : (id ? 'Pessoa removida' : '—'); };
const isOpen = (i) => !CLOSED.includes(i.status);
const isOverdue = (i) => !!i.due && isOpen(i) && i.due < today();
const spentOf = (id) => idx().spent.get(id) || 0;
const activeSprint = (pid) => db.sprints.find((s) => s.projectId === pid && s.state === 'active');
const childrenOf = (id) => idx().children.get(id) || [];
/* Progresso de uma tarefa pai = média das subtarefas (sem as canceladas); sem subtarefas, o valor digitado.
   Tarefa concluída mostra 100%, mesmo com subtarefas abertas: o status manda. */
function progressOf(i) {
  if (i.status === 'Concluído') return 100;
  const live = childrenOf(i.id).filter((k) => k.status !== 'Cancelado');
  if (!live.length) return i.done;
  return Math.round(live.reduce((a, k) => a + progressOf(k), 0) / live.length);
}
function activeUsers(includeId) {
  return db.users.filter((u) => u.active || u.id === includeId);
}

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
    .map((r, k) => ({ label: REL[r.type].label, other: issue(r.targetId), idx: k, removable: true }))
    .filter((x) => x.other);
  (idx().relIn.get(i.id) || []).forEach((r) => out.push({ label: REL[r.type].inv, other: r.from, idx: -1, removable: false }));
  return out;
}

/* ---------- Regras e ações sobre dados ---------- */
function setStatus(i, s) {
  if (i.status === s) return;
  const old = i.status;
  i.status = s;
  if (CLOSED.includes(s)) {
    i.closedAt = nowIso();
    if (s === 'Concluído') i.done = 100;
  } else {
    i.closedAt = null;
    if (CLOSED.includes(old) && i.done >= 100) i.done = 90; // reaberta: não continua com 100%
  }
  logAct(i, `alterou o status de "${old}" para "${s}"`);
}
/* true se pôr `parentId` como pai de `i` criaria ciclo (a própria tarefa ou uma das suas subtarefas) */
function wouldCycle(parentId, i) {
  const seen = new Set();
  for (let cur = issue(parentId); cur && !seen.has(cur.id); cur = cur.parentId ? issue(cur.parentId) : null) {
    if (cur.id === i.id) return true;
    seen.add(cur.id);
  }
  return false;
}
function applyField(i, field, v) {
  switch (field) {
    case 'title': if (v.trim()) { if (v.trim() !== i.title) logAct(i, 'alterou o título'); i.title = v.trim().slice(0, 300); } break;
    case 'description': if (v !== i.description) { i.description = v; logAct(i, 'alterou a descrição'); } break;
    case 'status': setStatus(i, v); break;
    case 'priority':
      if (v !== i.priority) { logAct(i, `alterou a prioridade para "${v}"`); i.priority = v; }
      break;
    case 'type':
      if (v !== i.type) { logAct(i, `alterou o tipo para "${v}"`); i.type = v; }
      break;
    case 'assigneeId':
      if (v !== i.assigneeId) { i.assigneeId = v; logAct(i, v ? `atribuiu a ${userName(v)}` : 'removeu o responsável'); }
      break;
    case 'sprintId': {
      const nv = v || null;
      if (nv && sprint(nv)?.state === 'closed') { warn('Esta sprint já foi concluída. Escolha outra.'); break; }
      if (nv && sprint(nv)?.projectId !== i.projectId) { warn('Escolha uma sprint deste projeto.'); break; }
      if (nv !== i.sprintId) { i.sprintId = nv; logAct(i, nv ? `adicionou à ${sprint(nv).name}` : 'removeu da sprint'); }
      break;
    }
    case 'versionId': i.versionId = v || null; break;
    case 'parentId': {
      const np = v || null;
      if (np && wouldCycle(np, i)) { warn('Uma tarefa não pode ser pai de si mesma nem de uma das suas subtarefas.'); break; }
      i.parentId = np;
      break;
    }
    case 'labels': i.labels = splitLabels(v).slice(0, 20); break;
    case 'start':
      if (v && i.due && v > i.due) { warn('A data de início não pode ser depois do prazo.'); break; }
      i.start = v;
      break;
    case 'due':
      if (v && i.start && v < i.start) { warn('O prazo não pode ser antes da data de início.'); break; }
      if (v !== i.due) { i.due = v; logAct(i, v ? `alterou o prazo para ${fmtDate(v)}` : 'removeu o prazo'); }
      break;
    case 'estimate': i.estimate = Math.max(0, num(v)); break;
    case 'points': i.points = v === '' ? null : Math.max(0, num(v)); break;
    case 'done': {
      if (childrenOf(i.id).length) break; // com subtarefas, o progresso vem delas
      const nd = clamp(Math.round(num(v)), 0, 100);
      if (i.status === 'Concluído' && nd < 100) { warn('Tarefa concluída fica com 100% de progresso. Reabra a tarefa para mudar o progresso.'); break; }
      if (nd === i.done) break;
      i.done = nd;
      if (i.done === 100 && isOpen(i)) setStatus(i, 'Concluído');
      logAct(i, `alterou o progresso para ${i.done}%`);
      break;
    }
  }
  i.updatedAt = nowIso();
}
/* Mover para outro projeto: recebe nova chave e perde sprint, versão e pai (que são do projeto antigo).
   As subtarefas que ficam no projeto antigo perdem esta tarefa como pai: pai e subtarefa são do mesmo projeto. */
function moveToProject(i, pid) {
  const p = proj(pid);
  if (!p || p.id === i.projectId) return;
  const old = proj(i.projectId);
  childrenOf(i.id).filter((k) => k.projectId !== pid).forEach((k) => {
    k.parentId = null;
    logAct(k, `perdeu a tarefa pai ${i.key}, que foi movida para ${p.name}`);
    k.updatedAt = nowIso();
  });
  p.counter = (p.counter || 0) + 1;
  const oldKey = i.key;
  i.projectId = pid;
  i.key = `${p.key}-${p.counter}`;
  i.number = p.counter;
  i.sprintId = null; i.versionId = null; i.parentId = null;
  const keep = new Set(fieldsOf(pid).map((f) => f.id));
  i.custom = Object.fromEntries(Object.entries(i.custom || {}).filter(([fid]) => keep.has(fid)));
  db.activity.forEach((a) => { if (a.issueId === i.id) a.projectId = pid; });
  logAct(i, `moveu de ${oldKey} (${old ? old.name : ''}) para ${p.name}`);
  i.updatedAt = nowIso();
}
/* Duplicar: copia os campos de planejamento; não copia tempo, comentários nem histórico.
   A cópia não entra numa sprint já concluída: nesse caso fica no backlog. */
function cloneIssue(i) {
  const p = proj(i.projectId);
  p.counter = (p.counter || 0) + 1;
  const sp = sprint(i.sprintId);
  const c = blankIssue({
    key: `${p.key}-${p.counter}`, number: p.counter, projectId: i.projectId, type: i.type,
    title: `Cópia de ${i.title}`.slice(0, 300), description: i.description, status: 'Novo', priority: i.priority,
    assigneeId: i.assigneeId, reporterId: db.meId, labels: [...i.labels], start: i.start, due: i.due,
    estimate: i.estimate, points: i.points, done: 0, parentId: i.parentId, sprintId: sp && sp.state !== 'closed' ? sp.id : null,
    versionId: i.versionId, relations: [], custom: { ...(i.custom || {}) },
  });
  db.issues.push(c);
  logAct(c, `criou a tarefa como cópia de ${i.key}`);
  return c;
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
  ids.forEach((id) => ui.sel.delete(id));
}
function deleteProject(id) {
  const ids = db.issues.filter((i) => i.projectId === id).map((i) => i.id);
  removeIssues(ids);
  db.activity = db.activity.filter((a) => a.projectId !== id);
  db.sprints = db.sprints.filter((s) => s.projectId !== id);
  db.versions = db.versions.filter((v) => v.projectId !== id);
  db.wiki = db.wiki.filter((w) => w.projectId !== id);
  db.queries = db.queries.filter((q) => q.project !== id);
  db.fields = db.fields.filter((f) => f.projectId !== id);
  db.projects.forEach((p) => { if (p.parentId === id) p.parentId = null; });
  db.projects = db.projects.filter((p) => p.id !== id);
  if (ui.project === id) ui.project = 'all';
}
/* Remover pessoa: sai das listas de escolha, mas o nome continua em tarefas, tempos e comentários antigos */
function deactivateUser(id) {
  const u = user(id);
  if (u) u.active = false;
}

/* ---------- Campos personalizados (por projeto) ---------- */
const FIELD_TYPES = { text: 'Texto', number: 'Número', date: 'Data', list: 'Lista' };
const fieldsOf = (pid) => db.fields.filter((f) => f.projectId === pid);
/* Converte o valor digitado para o tipo do campo; devolve '' quando o valor não serve */
function coerceCf(f, v) {
  if (v == null) return '';
  const s = typeof v === 'string' ? v.trim() : v;
  if (f.type === 'number') { const t = String(s).replace(',', '.'); if (t === '') return ''; const n = Number(t); return Number.isFinite(n) ? n : ''; }
  if (f.type === 'date') return isDay(String(s)) ? String(s) : '';
  if (f.type === 'list') return f.options.includes(String(s)) ? String(s) : '';
  return String(s).slice(0, 500);
}
function setCf(i, f, v) {
  const c = coerceCf(f, v);
  if (c === '') delete i.custom[f.id];
  else i.custom[f.id] = c;
}
/* Opções de lista: digitadas separadas por vírgula; sem repetidas nem vazias, no máximo 50 */
function parseOptions(s) {
  return [...new Set(String(s || '').split(',').map((x) => x.trim()).filter(Boolean))].slice(0, 50);
}
