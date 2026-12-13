'use strict';
/* Atlas · 50 eventos: cliques, formulários, alterações, atalhos, arrastar e soltar, outras abas e início. */

const readForm = (f) => Object.fromEntries(new FormData(f).entries());
let pressingAct = false; // o mouse está pressionado sobre um botão: alterações de campo esperam o clique
let pendingChange = null;
let remotePending = false; // outra aba mudou os dados enquanto um campo estava em edição
let wikiEditId = null; // página da wiki que está sendo digitada: a primeira tecla de cada edição guarda um desfazer

function flushPending() { const f = pendingChange; pendingChange = null; if (f) f(); }
/* Alteração de campo: com o mouse pressionado sobre um botão, espera o clique; senão, roda logo depois que o foco mudou,
   para a tela redesenhada devolver o foco ao controle certo, e não ao corpo da página. */
function later(fn) { if (pressingAct) pendingChange = fn; else setTimeout(fn, 0); }
/* Motivo pelo qual o nome não pode ser usado num campo do projeto; '' se pode */
function fieldNameProblem(name, projectId, exceptId = null) {
  if (/[:"]/.test(name)) return 'Nomes de campo não podem ter dois-pontos (:) nem aspas ("): a busca não consegue usá-los.';
  if (QUERY_KEYS.includes(cfKey({ name }))) return `"${name}" é um nome que a busca já usa. Escolha outro nome para o campo.`;
  if (fieldsOf(projectId).some((f) => f.id !== exceptId && cfKey(f) === cfKey({ name }))) return 'Já existe um campo com esse nome neste projeto.';
  return '';
}
/* Campos onde a tecla digita ou escolhe: atalhos de uma tecla e Ctrl+Z não atuam sobre eles */
const TYPING_SEL = 'textarea, select, input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=reset]):not([type=range]):not([type=color]):not([type=file])';
document.addEventListener('mousedown', (e) => {
  pressingAct = !!(e.target.closest && e.target.closest('[data-act]')) && !e.target.closest('select, input, textarea, label');
}, true);
document.addEventListener('mouseup', () => { pressingAct = false; setTimeout(flushPending, 0); }, true);

/* Abrir uma tarefa: se houver texto não enviado no diálogo atual, pergunta antes */
function requestOpen(id) {
  const m = ui.modal;
  if (m && m.type === 'issue' && m.id === id) return;
  if (hasUnsent()) return guardUnsent(() => openModal({ type: 'issue', id }), 'Trocar de tarefa?', 'Trocar');
  ui.drafts = {};
  openModal({ type: 'issue', id });
}

/* Horas, estimativa e pontos são campos de texto (para aceitar a vírgula): só números sem sinal, como "1,5" */
const NUMERO_DIGITADO = /^\d+([.,]\d+)?$/;
const MSG_NUMERO = 'Use números maiores ou iguais a zero, por exemplo 1,5.';
/* Limite de horas por lançamento: acima dele o lançamento é recusado com aviso, sem gravar */
const LIMITE_HORAS = 999;
const MSG_LIMITE_HORAS = `O limite é de ${LIMITE_HORAS} horas por lançamento. Informe até ${LIMITE_HORAS}, ou divida o tempo em mais de um lançamento.`;
const MSG_DATA_INCOMPLETA = 'Data inválida ou incompleta: o campo não foi salvo. Corrija a data ou apague o conteúdo.';
/* Limites de texto: acima deles o app recusa e avisa, sem gravar texto cortado em silêncio */
const TITULO_MAX = 300;
const TEMPO_COMENTARIO_MAX = 500;
const MSG_TITULO_LIMITE = `O título pode ter no máximo ${TITULO_MAX} caracteres. Encurte o texto para salvar: nada foi gravado.`;
const MSG_TEMPO_COMENTARIO_LIMITE = `O comentário do lançamento de tempo pode ter no máximo ${TEMPO_COMENTARIO_MAX} caracteres. Encurte o texto para salvar: nada foi gravado.`;
const MSG_TITULO_VAZIO = 'Informe um título para a tarefa.';
const MSG_DATAS = 'A data de início não pode ser depois do prazo.';
/* Cria a tarefa a partir do formulário (modal ou atalho C). Erro de título ou de datas marca o campo (aria-invalid,
   mensagem ligada por aria-describedby), leva o foco a ele e mostra o aviso; a tarefa não é criada. */
function createIssueFromForm(d, f) {
  const title = (d.title || '').trim();
  if (!title) {
    guardarErro('title', { idErro: 'erro-titulo', msg: MSG_TITULO_VAZIO, ancora: 'title' });
    reaplicarErros();
    warn(MSG_TITULO_VAZIO);
    f.elements.title.focus();
    return;
  }
  if (title.length > TITULO_MAX) { warn(MSG_TITULO_LIMITE); return; }
  if ((d.start && !isDay(d.start)) || (d.due && !isDay(d.due))) { warn(MSG_DATA_INCOMPLETA); return; } // ano com mais de 4 dígitos: o navegador aceita, e aqui é recusado
  if (d.start && d.due && d.start > d.due) {
    guardarErro('start', { idErro: 'erro-datas', msg: MSG_DATAS, ancora: 'due' }); // a mensagem fica depois do par Início/Prazo
    guardarErro('due', { idErro: 'erro-datas', msg: MSG_DATAS, ancora: 'due' });
    reaplicarErros();
    warn(MSG_DATAS);
    f.elements.start.focus();
    return;
  }
  for (const k of ['estimate', 'points']) { const v = String(d[k] ?? '').trim(); if (v && !NUMERO_DIGITADO.test(v)) { warn(MSG_NUMERO); return; } } // antes, o navegador recusava "-3"; agora o aviso é o mesmo nas duas telas
  const p = proj(d.projectId);
  if (!p) { warn('Selecione um projeto.'); return; }
  // campo personalizado de data com ano de 5 dígitos: setCf o descartaria sem aviso, então a criação é recusada
  if (fieldsOf(p.id).some((fl) => fl.type === 'date' && dataInvalida(d['cf_' + fl.id]))) { warn(MSG_DATA_INCOMPLETA); return; }
  const back = lastKey;
  lastKey = '';
  ui.modal = null;
  ui.drafts = {};
  commit(() => {
    const i = addIssue(db, {
      projectId: p.id, type: d.type || 'Tarefa', title: title.slice(0, 300), description: d.description || '',
      priority: d.priority || 'Normal', assigneeId: d.assigneeId || '', reporterId: db.meId,
      sprintId: d.sprintId || null, versionId: d.versionId || null, parentId: d.parentId || null,
      start: d.start || '', due: d.due || '', estimate: Math.max(0, num(d.estimate)),
      points: d.points === '' || d.points == null ? null : Math.max(0, num(d.points)), labels: splitLabels(d.labels).slice(0, 20),
    });
    fieldsOf(p.id).forEach((fl) => setCf(i, fl, d['cf_' + fl.id]));
    logAct(i, 'criou a tarefa');
  }, 'tarefa criada', true);
  focusKey(back);
}

/* Ações de sprint e de tarefa que pedem confirmação */
async function sprintClose(id) {
  const s = sprint(id);
  if (!s) return;
  const unfinished = db.issues.filter((i) => i.sprintId === id && isOpen(i));
  if (unfinished.length) {
    const ok = await ask({ title: 'Concluir a sprint?', message: `${plural(unfinished.length, 'tarefa aberta voltará', 'tarefas abertas voltarão')} para o backlog.`, ok: 'Concluir sprint' });
    if (!ok) return;
  }
  // outra aba pode ter removido a sprint enquanto o diálogo estava aberto: não grava nada nem oferece desfazer
  if (!sprint(id)) { warn('Esta sprint foi removida em outra aba enquanto você confirmava.'); return; }
  commit(() => { // busca de novo: outra aba pode ter salvado enquanto o diálogo estava aberto
    const cur = sprint(id);
    const abertas = db.issues.filter((i) => i.sprintId === id && isOpen(i));
    cur.carried = abertas.map((i) => i.id); // o burndown desta sprint continua contando essas tarefas
    cur.closedOn = today();
    abertas.forEach((i) => { i.sprintId = null; logAct(i, `voltou ao backlog ao concluir ${cur.name}`); });
    cur.state = 'closed';
  }, `sprint concluída (${s.name})`, true);
}
async function deleteIssues(ids, label) {
  const ok = await ask({ title: ids.length === 1 ? 'Excluir tarefa?' : 'Excluir ' + ids.length + ' tarefas?', message: `A exclusão remove ${label}, junto com o tempo, os comentários e o histórico. É possível desfazer logo em seguida.`, ok: 'Excluir', danger: true });
  if (!ok) return;
  ui.modal = null;
  commit(() => removeIssues(ids), ids.length === 1 ? 'tarefa excluída' : `${ids.length} tarefas excluídas`, true, true);
}

/* Cabeçalho do modal em foco: ações de tarefa */
function currentIssueId() { return ui.modal && ui.modal.type === 'issue' ? ui.modal.id : null; }

/* Tarefas selecionadas que a lista atual não mostra (filtro, busca, projeto ou página): o lote as alcança mesmo assim, então o aviso diz quantas são */
function notaForaDaLista(ids) {
  const visiveis = new Set(sortedIssues().slice(0, ui.page * PAGE).map((i) => i.id));
  const fora = ids.filter((id) => !visiveis.has(id)).length;
  return fora ? ` (${plural(fora, 'tarefa fora da lista atual', 'tarefas fora da lista atual')})` : '';
}

/* Mudanças rápidas em lote (Lista) */
function applyBulk(field, value) {
  if (!value) return; // opção de valor vazio ("Alterar status…", "Mover para sprint…" etc.) não é ação
  let ids = [...ui.sel];
  if (!ids.length) return;
  let skipped = 0;
  if (field === 'sprintId' && value && value !== 'none') {
    const sp = sprint(value);
    if (sp && sp.state === 'closed') { warn('Esta sprint já foi concluída. Escolha outra.'); return; }
    if (sp) { // a sprint é de um projeto: só entram nela as tarefas desse projeto
      ids = ids.filter((id) => issue(id)?.projectId === sp.projectId);
      skipped = ui.sel.size - ids.length;
      if (!ids.length) { warn('Nenhuma das tarefas selecionadas é do projeto dessa sprint.'); return; }
    }
  }
  const v = value === 'none' ? (field === 'sprintId' ? null : '') : value;
  const nota = notaForaDaLista(ids);
  commit(() => {
    ids.forEach((id) => {
      const i = issue(id);
      if (!i) return;
      if (field === 'status') setStatus(i, v);
      else if (field === 'priority') applyField(i, 'priority', v);
      else if (field === 'assigneeId') applyField(i, 'assigneeId', v);
      else if (field === 'sprintId') applyField(i, 'sprintId', v || '');
    });
    ui.sel.clear();
  }, `alteração em ${plural(ids.length, 'tarefa', 'tarefas')}${nota}`, true);
  if (skipped) warn(`${plural(skipped, 'tarefa não foi movida', 'tarefas não foram movidas')}: a sprint é de outro projeto.`);
}

/* Ações que criam, duplicam, iniciam ou concluem algo: um clique com ponteiro logo depois, na região do mesmo controle, não pode repetir a ação */
const ACOES_SEM_REPETICAO = ['wiki-new', 'clone', 'sprint-start', 'sprint-close'];
const JANELA_REPETICAO_MS = 1000; // passa de um duplo clique lento (cerca de 700 ms); um clique a mais de 1 s do último que valeu age normalmente
const FOLGA_REPETICAO_PX = 6; // folga em volta do controle clicado, para a pequena variação do ponteiro entre dois cliques
let ultimaAcaoSemRepeticao = null; // { regiao, t }: região do controle e timeStamp do último clique que valeu (ação ou repetição bloqueada)
/* O primeiro clique redesenha a tela e o controle novo fica no mesmo lugar, então um segundo clique na mesma região cairia nele.
   Não se usa a contagem de cliques do navegador (detail): com 700 ms de pausa o segundo clique chega com detail = 1. */
function regiaoDoControle(el) {
  const r = el.getBoundingClientRect();
  return { x0: r.left - FOLGA_REPETICAO_PX, x1: r.right + FOLGA_REPETICAO_PX, y0: r.top - FOLGA_REPETICAO_PX, y1: r.bottom + FOLGA_REPETICAO_PX };
}
function cliqueRepetido(janela, e) {
  if (!janela || e.timeStamp - janela.t >= JANELA_REPETICAO_MS) return false;
  const r = janela.regiao;
  return e.clientX >= r.x0 && e.clientX <= r.x1 && e.clientY >= r.y0 && e.clientY <= r.y1;
}
document.addEventListener('click', (e) => {
  flushPending();
  // Todo clique encerra a janela anterior; abaixo, só um clique com ponteiro numa dessas ações (ou um repetido bloqueado) a abre de novo.
  // Assim Desfazer, OK de confirmação, clique no overlay etc. não herdam a janela.
  const janela = ultimaAcaoSemRepeticao;
  ultimaAcaoSemRepeticao = null;
  if (e.target.id === 'modal') { closeModal(); return; }
  const dlg = e.target.closest('[data-dialog]');
  if (dlg && ui.modal && ui.modal.finish) { ui.modal.finish(dlg.dataset.dialog === 'ok'); return; }
  if (e.target.closest('select, input, textarea, label')) return;
  const el = e.target.closest('[data-act]');
  if (!el) {
    const card = e.target.closest('tr[data-id], [data-drag]');
    if (card && !e.target.closest('a, button')) requestOpen(card.dataset.id || card.dataset.drag);
    return;
  }
  if (el.tagName === 'A') e.preventDefault();
  const act = el.dataset.act;
  const id = el.dataset.id;
  // Clique com ponteiro na região de uma dessas ações, logo depois dela, é repetição: não age, e a janela recomeça neste clique
  // (Concluir sprint logo após Iniciar; uma página ou cópia a mais). Enter e clique por script (detail = 0) não são bloqueados nem abrem a janela.
  if (e.detail > 0) {
    if (cliqueRepetido(janela, e)) { ultimaAcaoSemRepeticao = { regiao: janela.regiao, t: e.timeStamp }; e.preventDefault(); return; }
    if (ACOES_SEM_REPETICAO.includes(act)) ultimaAcaoSemRepeticao = { regiao: regiaoDoControle(el), t: e.timeStamp };
  }

  switch (act) {
    case 'theme': return toggleTheme();
    case 'view': ui.view = el.dataset.view; ui.modal = null; ui.page = 1; render(); return gravaVisao();
    case 'open': return requestOpen(id);
    case 'close': return closeModal();
    case 'palette': return openModal({ type: 'palette' });
    case 'new': return openModal({ type: 'new', defaults: ui.project !== 'all' ? { projectId: ui.project } : {} });
    case 'new-sub': {
      const i = issue(id);
      return guardUnsent(() => openModal({ type: 'new', defaults: { projectId: i.projectId, parentId: i.id } }));
    }
    case 'select-project': ui.project = id; ui.boardSprint = 'active'; ui.page = 1; return render();
    case 'sort':
      if (ui.sortKey === el.dataset.key) ui.sortDir *= -1;
      else { ui.sortKey = el.dataset.key; ui.sortDir = 1; }
      return render();
    case 'sort-dir': ui.sortDir *= -1; return render();
    case 'clear-filters':
      Object.assign(ui, { q: '', fStatus: '', fPrio: '', fType: '', fAssignee: '', fSprint: '', page: 1 });
      return render();
    case 'save-filter': return openModal({ type: 'filter' });
    case 'apply-filter': {
      const q = db.queries.find((x) => x.id === id);
      if (!q) return;
      Object.assign(ui, { view: 'lista', project: q.project, q: q.q, fStatus: q.fStatus, fPrio: q.fPrio, fType: q.fType, fAssignee: q.fAssignee, fSprint: q.fSprint, sortKey: q.sortKey, sortDir: q.sortDir, page: 1 });
      render();
      return gravaVisao();
    }
    case 'del-filter': {
      const q = db.queries.find((x) => x.id === id);
      if (!q) return;
      ask({ title: 'Excluir filtro?', message: `O filtro "${q.name}" será removido.`, ok: 'Excluir', danger: true })
        .then((ok) => { if (ok) commit(() => { db.queries = db.queries.filter((x) => x.id !== id); }, 'filtro excluído', true, true); });
      return;
    }
    case 'more': ui.page += 1; return render();
    case 'csv': return exportCsv();
    case 'csv-time': return exportTimeCsv();
    case 'time-all': ui.timeFrom = ''; ui.timeTo = ''; return render();
    case 'bulk-clear': ui.sel.clear(); return render();
    case 'bulk-delete': {
      const ids = [...ui.sel];
      if (!ids.length) return;
      return deleteIssues(ids, plural(ids.length, 'tarefa selecionada', 'tarefas selecionadas') + notaForaDaLista(ids));
    }
    case 'delete-issue': {
      const i = issue(id);
      if (!i) return;
      return deleteIssues([id], `${i.key} "${i.title}"`);
    }
    case 'clone': {
      const i = issue(id);
      if (!i) return;
      return guardUnsent(() => {
        let c = null;
        commit(() => { c = cloneIssue(i); }, 'cópia da tarefa', true);
        if (c) { ui.drafts = {}; openModal({ type: 'issue', id: c.id }); }
      });
    }
    case 'add-rel': {
      const i = issue(id);
      const type = $('#rel-type').value;
      const key = $('#rel-key').value.trim().toUpperCase();
      const t = db.issues.find((x) => x.key === key);
      if (!t) { warn('Tarefa não encontrada. Confira a chave (ex.: WEB-3).'); return; }
      if (t.id === i.id) { warn('Uma tarefa não pode se relacionar com ela mesma.'); return; }
      if (i.relations.some((r) => r.type === type && r.targetId === t.id)) { warn('Essa relação já existe.'); return; }
      ui.drafts['rel-key'] = '';
      return commit(() => { i.relations.push({ type, targetId: t.id }); logAct(i, `${REL[type].label} ${t.key}`); }, 'relação adicionada');
    }
    case 'rm-rel': {
      const i = issue(id);
      return commit(() => { i.relations.splice(+el.dataset.idx, 1); }, 'relação removida', true, true);
    }
    case 'add-time': {
      const i = issue(id);
      const bruto = $('#t-h').value.trim(); // campo de texto: aceita vírgula ("1,5") e ponto ("1.5")
      const h = num(bruto);
      if (!NUMERO_DIGITADO.test(bruto) || h <= 0) { warn('Informe a quantidade de horas, por exemplo 1,5.'); return; }
      if (h > LIMITE_HORAS) { warn(MSG_LIMITE_HORAS); return; } // recusa sem gravar: o valor digitado fica no campo para corrigir
      const campoData = $('#t-d');
      if (campoData.validity && campoData.validity.badInput) { warn(MSG_DATA_INCOMPLETA); return; } // 31/02 digitado: o campo vem vazio, e hoje não entra no lugar
      const date = campoData.value || today(); // campo vazio: hoje, como antes
      if (!isDay(date)) { warn(MSG_DATA_INCOMPLETA); return; } // ano com mais de 4 dígitos
      const comment = $('#t-c').value.trim();
      if (comment.length > TEMPO_COMENTARIO_MAX) { warn(MSG_TEMPO_COMENTARIO_LIMITE); return; } // o texto fica no campo para encurtar
      ui.drafts['t-h'] = ''; ui.drafts['t-c'] = '';
      return commit(() => {
        db.time.push({ id: uid(), issueId: i.id, userId: db.meId, hours: h, date, comment });
        logAct(i, `registrou ${fmtH(h)} de trabalho`);
      }, 'tempo registrado');
    }
    case 'rm-time':
      ui.focusFallback = 't-h'; // o lançamento some: o foco vai para o campo de horas, não para o início do diálogo
      return commit(() => { db.time = db.time.filter((t) => t.id !== el.dataset.tid); }, 'lançamento de tempo removido', true, true);
    case 'add-comment': {
      const i = issue(id);
      const text = $('#c-text').value.trim();
      if (!text) { warn('Escreva o comentário antes de enviar.'); return; }
      ui.drafts['c-text'] = '';
      return commit(() => {
        db.comments.push({ id: uid(), issueId: i.id, userId: db.meId, text: text.slice(0, 5000), at: nowIso() });
        logAct(i, 'comentou');
      }, 'comentário publicado');
    }
    case 'rm-comment':
      ui.focusFallback = 'c-text'; // o comentário some: o foco vai para o campo de novo comentário
      return commit(() => { db.comments = db.comments.filter((c) => c.id !== el.dataset.cid); }, 'comentário excluído', true, true);

    case 'sprint-start': {
      const s = sprint(id);
      if (activeSprint(s.projectId)) { warn('Já existe uma sprint ativa neste projeto. Conclua-a antes.'); return; }
      commit(() => { s.state = 'active'; }, `sprint iniciada (${s.name})`, true);
      // o botão Iniciar sai ao redesenhar: o foco vai para Editar, no mesmo cartão, e não para a área principal.
      // Editar e não Concluir sprint: um segundo Enter em Concluir fecharia a sprint sem confirmação (sem tarefas abertas)
      const cartao = $$('section.card.sprint').find((el) => el.dataset.dropSprint === s.id);
      const editar = cartao && cartao.querySelector('[data-act="sprint-edit"]');
      if (editar) editar.focus();
      return;
    }
    case 'sprint-edit': {
      if (!sprint(id)) return;
      return openModal({ type: 'sprint', id }); // nome e datas, em qualquer estado
    }
    case 'sprint-close': return sprintClose(id);
    case 'sprint-del': {
      const s = sprint(id);
      if (db.issues.some((i) => i.sprintId === id)) { warn('Mova as tarefas desta sprint antes de excluí-la.'); return; }
      ask({ title: 'Excluir sprint?', message: `A sprint "${s.name}" será excluída.`, ok: 'Excluir', danger: true })
        .then((ok) => { if (ok) commit(() => { db.sprints = db.sprints.filter((x) => x.id !== s.id); }, 'sprint excluída', true, true); });
      return;
    }
    case 'version-del':
      ask({ title: 'Excluir versão?', message: 'As tarefas continuam, sem versão de destino.', ok: 'Excluir', danger: true })
        .then((ok) => {
          if (!ok) return;
          commit(() => {
            db.issues.forEach((i) => { if (i.versionId === id) i.versionId = null; });
            db.versions = db.versions.filter((v) => v.id !== id);
          }, 'versão excluída', true, true);
        });
      return;
    case 'version-edit': return openModal({ type: 'version', id });

    case 'wiki-select': ui.wikiId = id; return render();
    case 'wiki-new': {
      const pid = ui.project !== 'all' ? ui.project : (db.projects[0] && db.projects[0].id);
      if (!pid) { warn('Crie um projeto antes de criar uma página.'); return; }
      const pg = { id: uid(), projectId: pid, title: 'Nova página', body: '', updatedAt: nowIso() };
      return commit(() => { db.wiki.push(pg); ui.wikiId = pg.id; }, 'página criada', true);
    }
    case 'wiki-del':
      ask({ title: 'Excluir página?', message: 'A página da wiki será removida.', ok: 'Excluir', danger: true })
        .then((ok) => { if (ok) commit(() => { db.wiki = db.wiki.filter((w) => w.id !== id); ui.wikiId = null; }, 'página excluída', true, true); });
      return;

    case 'cal-nav': {
      const dir = Number(el.dataset.dir);
      if (dir === 0) { ui.calMonth = ''; return render(); }
      const base = /^\d{4}-\d{2}$/.test(ui.calMonth) ? ui.calMonth : today().slice(0, 7);
      const [y, m] = base.split('-').map(Number);
      ui.calMonth = new Date(Date.UTC(y, m - 1 + dir, 1)).toISOString().slice(0, 7);
      return render();
    }

    case 'proj-edit': {
      const p = proj(id);
      if (!p) return;
      askText({ title: 'Renomear projeto', label: 'Novo nome do projeto', value: p.name, ok: 'Salvar' }).then((name) => {
        const cur = proj(id); // busca de novo: outra aba pode ter mudado os projetos enquanto o diálogo estava aberto
        if (name && name.trim() && cur) commit(() => { cur.name = name.trim().slice(0, 80); }, 'projeto renomeado', true);
      });
      return;
    }
    case 'proj-del': {
      const p = proj(id);
      if (!p) return;
      const n = db.issues.filter((i) => i.projectId === id).length;
      const subs = db.projects.filter((x) => x.parentId === id).length;
      const v = db.versions.filter((x) => x.projectId === id).length;
      const campos = fieldsOf(id).length; // deleteProject apaga os campos e os filtros salvos deste projeto
      const filtros = db.queries.filter((x) => x.project === id).length;
      ask({ title: `Excluir o projeto ${p.name}?`, message: `Serão excluídas ${plural(n, 'tarefa', 'tarefas')}, sprints, versões e páginas da wiki deste projeto. ${subs ? `${plural(subs, 'subprojeto ficará', 'subprojetos ficarão')} sem projeto pai. ` : ''}${v ? `${plural(v, 'versão será removida', 'versões serão removidas')}. ` : ''}${campos ? `${plural(campos, 'campo personalizado será excluído', 'campos personalizados serão excluídos')}. ` : ''}${filtros ? `${plural(filtros, 'filtro salvo será excluído', 'filtros salvos serão excluídos')}. ` : ''}É possível desfazer logo em seguida.`, ok: 'Excluir projeto', danger: true })
        .then((ok) => { if (ok) commit(() => deleteProject(id), 'projeto excluído', true, true); });
      return;
    }
    case 'user-del': {
      const u = user(id);
      if (!u || id === db.meId) return;
      ask({ title: `Remover ${u.name}?`, message: 'A pessoa sai das listas de escolha. Tarefas, tempos e comentários antigos continuam com o nome dela.', ok: 'Remover', danger: true })
        .then((ok) => { if (ok) commit(() => deactivateUser(id), 'pessoa removida', true, true); });
      return;
    }
    case 'user-restore': return commit(() => { const u = user(id); if (u) u.active = true; }, 'pessoa reativada');
    case 'export': return exportJson();
    case 'import-pick': { const f = $('#import-file'); if (f) f.click(); return; }
    case 'reset':
      ask({ title: 'Apagar tudo e carregar o exemplo?', message: 'Projetos, pessoas, tarefas, sprints, versões, campos personalizados, filtros salvos e wiki serão substituídos pelo exemplo. Exporte um backup antes, se precisar. É possível desfazer logo em seguida.', ok: 'Apagar tudo', danger: true })
        .then((ok) => {
          if (!ok) return;
          commit(() => { db = seed(); ui.project = 'all'; ui.modal = null; ui.wikiId = null; ui.sel.clear(); ui.drafts = {}; }, 'dados substituídos pelo exemplo', true);
        });
      return;
    case 'cf-edit': {
      const fl0 = db.fields.find((x) => x.id === id);
      if (!fl0) return;
      const rename = (value) => askText({ title: 'Renomear campo', label: 'Novo nome do campo', value, ok: 'Salvar' }).then((txt) => {
        const name = (txt || '').trim().slice(0, 60);
        if (!name) return;
        const fl = db.fields.find((x) => x.id === id); // busca de novo: outra aba pode ter mudado os campos
        if (!fl) return;
        const problem = fieldNameProblem(name, fl.projectId, fl.id);
        if (problem) { warn(problem); return rename(name); } // o diálogo volta com o nome digitado, para corrigir
        commit(() => { fl.name = name; }, 'campo renomeado', true);
      });
      rename(fl0.name);
      return;
    }
    case 'cf-opts': {
      const fl = db.fields.find((x) => x.id === id);
      if (!fl || fl.type !== 'list') return;
      askText({ title: `Opções de ${fl.name}`, label: 'Opções, separadas por vírgula', value: fl.options.join(', '), ok: 'Salvar' }).then(async (txt) => {
        if (!txt) return;
        const options = parseOptions(txt);
        if (!options.length) { warn('Informe pelo menos uma opção.'); return; }
        const cur = db.fields.find((x) => x.id === id); // busca de novo: outra aba pode ter mudado os campos
        if (!cur) return;
        // valores que saem da lista são apagados das tarefas: antes, avisa quantas tarefas perdem o valor (como em "Excluir campo")
        const saem = (f) => db.issues.filter((i) => i.projectId === f.projectId && i.custom && f.id in i.custom && !options.includes(String(i.custom[f.id])));
        const afetadas = saem(cur).length;
        if (afetadas) {
          const ok = await ask({ title: 'Retirar opções?', message: `${plural(afetadas, 'tarefa perderá', 'tarefas perderão')} o valor de "${cur.name}", porque a opção usada saiu da lista. É possível desfazer logo em seguida.`, ok: 'Salvar opções', danger: true });
          if (!ok) return;
        }
        const atual = db.fields.find((x) => x.id === id); // de novo: o diálogo de confirmação pode ter ficado aberto
        if (!atual) return;
        commit(() => {
          const apagar = saem(atual);
          atual.options = options;
          apagar.forEach((i) => { delete i.custom[atual.id]; });
        }, `opções do campo alteradas${afetadas ? ` (${plural(afetadas, 'valor apagado', 'valores apagados')} das tarefas)` : ''}`, true);
      });
      return;
    }
    case 'cf-del': {
      const fl = db.fields.find((x) => x.id === id);
      if (!fl) return;
      const n = db.issues.filter((i) => i.projectId === fl.projectId && i.custom && fl.id in i.custom).length;
      ask({ title: `Excluir o campo ${fl.name}?`, message: n ? `Os valores preenchidos em ${plural(n, 'tarefa', 'tarefas')} serão excluídos. É possível desfazer logo em seguida.` : 'Nenhuma tarefa usa este campo ainda.', ok: 'Excluir', danger: true })
        .then((ok) => {
          if (!ok) return;
          commit(() => {
            db.fields = db.fields.filter((x) => x.id !== fl.id);
            db.issues.forEach((i) => { if (i.custom) delete i.custom[fl.id]; });
          }, 'campo excluído', true, true);
        });
      return;
    }
    case 'backup-download': return downloadBackup(el.dataset.key, el.dataset.n);
    case 'backup-discard': {
      const key = el.dataset.key;
      return ask({ title: 'Descartar cópia?', message: 'O texto original dos dados ilegíveis será apagado deste navegador. Isso não pode ser desfeito.', ok: 'Descartar', danger: true })
        .then((ok) => {
          if (!ok) return;
          try { localStorage.removeItem(key); } catch (_) { /* segue */ }
          notify('Cópia descartada.');
          render();
        });
    }
    case 'pending-download': {
      if (pendingRaw != null) download('atlas-dados-ilegiveis.json', 'application/json', pendingRaw);
      return;
    }
  }
});

document.addEventListener('submit', (e) => {
  const f = e.target;
  const kind = f.dataset && f.dataset.form;
  if (!kind) return;
  e.preventDefault();
  const d = readForm(f);
  switch (kind) {
    case 'issue': return createIssueFromForm(d, f);
    case 'sprint': {
      const name = (d.name || '').trim();
      if (!name) { warn('Dê um nome para a sprint.'); return; }
      if ((d.start && !isDay(d.start)) || (d.end && !isDay(d.end))) { warn(MSG_DATA_INCOMPLETA); return; }
      if (!d.start || !d.end || d.start > d.end) { warn('A data de início precisa ser anterior ou igual à data de fim.'); return; }
      return commit(() => db.sprints.push({ id: uid(), projectId: d.projectId, name: name.slice(0, 80), start: d.start, end: d.end, state: 'planned' }), 'sprint criada', true);
    }
    case 'sprint-edit': {
      const cur = sprint(f.dataset.id); // lida agora: não há espera até a gravação, então outra aba não muda isso no meio
      if (!cur) { warn('Esta sprint não existe mais. Nada foi alterado.'); return closeModal(true); }
      const name = (d.name || '').trim();
      if (!name) { warn('Dê um nome para a sprint.'); return; }
      if (!d.start || !d.end) { warn('Informe as datas de início e de fim da sprint.'); return; }
      if (!isDay(d.start) || !isDay(d.end)) { warn(MSG_DATA_INCOMPLETA); return; } // ano com mais de 4 dígitos
      if (d.start > d.end) { warn('A data de início precisa ser anterior ou igual à data de fim.'); return; }
      const back = lastKey; // devolve o foco ao botão Editar do cartão, como ao fechar sem salvar
      lastKey = '';
      ui.modal = null;
      commit(() => { cur.name = name.slice(0, 80); cur.start = d.start; cur.end = d.end; }, 'sprint alterada', true);
      focusKey(back);
      return;
    }
    case 'version': {
      const name = (d.name || '').trim();
      if (!name) { warn('Dê um nome para a versão.'); return; }
      if (d.due && !isDay(d.due)) { warn(MSG_DATA_INCOMPLETA); return; }
      return commit(() => db.versions.push({ id: uid(), projectId: d.projectId, name: name.slice(0, 80), due: d.due || '', description: (d.description || '').slice(0, 300) }), 'versão criada', true);
    }
    case 'version-edit': {
      const v = db.versions.find((x) => x.id === f.dataset.id);
      const name = (d.name || '').trim();
      if (!v) return;
      if (!name) { warn('Dê um nome para a versão.'); return; }
      if (d.due && !isDay(d.due)) { warn(MSG_DATA_INCOMPLETA); return; }
      ui.modal = null;
      return commit(() => { v.name = name.slice(0, 80); v.due = d.due || ''; v.description = (d.description || '').slice(0, 300); }, 'versão alterada', true);
    }
    case 'project': {
      const name = (d.name || '').trim();
      const key = (d.key || '').trim().toUpperCase();
      if (!name || !/^[A-Z][A-Z0-9]{1,7}$/.test(key)) { warn('Chave inválida: use de 2 a 8 letras ou números, começando por letra.'); return; }
      if (db.projects.some((p) => p.key === key)) { warn('Já existe um projeto com essa chave.'); return; }
      return commit(() => db.projects.push({ id: uid(), key, name: name.slice(0, 80), description: (d.description || '').slice(0, 300), parentId: d.parentId || null, counter: 0 }), 'projeto criado', true);
    }
    case 'field': {
      const pid = adminProjId();
      const name = (d.name || '').trim().slice(0, 60);
      if (!pid) { warn('Crie um projeto antes de criar campos.'); return; }
      if (!name) { warn('Dê um nome ao campo.'); return; }
      if (!Object.prototype.hasOwnProperty.call(FIELD_TYPES, d.type)) { warn('Escolha o tipo do campo.'); return; }
      const options = d.type === 'list' ? parseOptions(d.options) : [];
      if (d.type === 'list' && !options.length) { warn('Campos de lista precisam de pelo menos uma opção.'); return; }
      const problem = fieldNameProblem(name, pid);
      if (problem) { warn(problem); return; }
      return commit(() => { db.fields.push({ id: uid(), projectId: pid, name, type: d.type, options }); }, 'campo criado', true);
    }
    case 'user': {
      const name = (d.name || '').trim();
      if (!name) { warn('Informe o nome da pessoa.'); return; }
      return commit(() => db.users.push({ id: uid(), name: name.slice(0, 80), color: COLORS[db.users.length % COLORS.length], active: true }), 'pessoa adicionada', true);
    }
    case 'filter': {
      const name = (d.name || '').trim();
      if (!name) { warn('Dê um nome ao filtro.'); return; }
      ui.modal = null;
      return commit(() => db.queries.push({
        id: uid(), name: name.slice(0, 60), project: ui.project, q: ui.q, fStatus: ui.fStatus, fPrio: ui.fPrio, fType: ui.fType,
        fAssignee: ui.fAssignee, fSprint: ui.fSprint, sortKey: ui.sortKey, sortDir: ui.sortDir,
      }), 'filtro salvo', true);
    }
    case 'textask': {
      const v = (d.value || '').trim();
      if (!v) { warn('Informe um valor.'); return; }
      if (ui.modal && ui.modal.finish) ui.modal.finish(v);
      return;
    }
  }
});

/* Título apagado na edição: a alteração não é gravada e o título anterior continua salvo. O campo fica com o texto pendente
   e o aviso ligado a ele, até ser preenchido (a mensagem sai na digitação, ver revalidarCampo). O erro fica em ui.modal,
   então sobrevive aos redesenhos do modal (por exemplo, ao gravar a descrição). */
function recusarTituloVazio(valor) {
  guardarErro('title', { idErro: 'erro-titulo', msg: 'O título não pode ficar vazio. Digite um título para salvar.', ancora: 'title', valor });
  reaplicarErros();
  warn('O título não pode ficar vazio. A alteração não foi salva.');
}
/* Campo marcado como inválido: a marcação sai assim que o valor digitado passa na regra. Título: tem texto.
   Datas da nova tarefa: o início não é depois do prazo. Na edição, enquanto o título segue vazio, o texto pendente acompanha a digitação. */
function revalidarCampo(el) {
  const nome = el.name || el.dataset.field;
  if (nome === 'title') {
    if (el.value.trim()) { desmarcarErro(el, 'erro-titulo'); soltarErro('title'); }
    else if (ui.modal && ui.modal.erros && ui.modal.erros.title) guardarErro('title', { ...ui.modal.erros.title, valor: el.value });
    return;
  }
  if ((nome === 'start' || nome === 'due') && el.form && el.form.dataset.form === 'issue') {
    const { start, due } = el.form.elements;
    if (!(start.value && due.value && start.value > due.value)) { desmarcarErro(start, 'erro-datas'); desmarcarErro(due, 'erro-datas'); soltarErro('start'); soltarErro('due'); }
  }
}

/* Mudança de campo (filtros, edição de tarefa, administração). Também chamada ao sair de um campo de data. */
function onChange(e) {
  const el = e.target;
  const ds = el.dataset;
  if (ds.pref === 'atalhos') return definirAtalhosUmaTecla(el.checked);
  if (ds.sel) {
    if (ds.sel === 'project') { ui.project = el.value; ui.boardSprint = 'active'; ui.page = 1; return render(); }
    if (ds.sel === 'me') return commit(() => { db.meId = el.value; }, 'pessoa atual alterada');
    if (ds.sel === 'board-sprint') { ui.boardSprint = el.value; return render(); }
  }
  if (ds.adminProj !== undefined) { ui.adminProj = el.value; return render(); }
  if (ds.filter) { ui[ds.filter] = el.value; ui.page = 1; return render(); }
  if (ds.act === 'sel-all') {
    const ids = sortedIssues().slice(0, ui.page * PAGE).map((i) => i.id);
    ids.forEach((id) => (el.checked ? ui.sel.add(id) : ui.sel.delete(id)));
    return render();
  }
  if (ds.selIssue !== undefined) {
    if (el.checked) ui.sel.add(ds.selIssue); else ui.sel.delete(ds.selIssue);
    return render();
  }
  if (ds.bulk !== undefined) return applyBulk(ds.bulk, el.value);
  if (ds.cf !== undefined) { // campo personalizado, na tarefa aberta
    const iid = ds.id; const fid = ds.cf;
    const raw = el.value;
    const incompleta = !!(el.validity && el.validity.badInput); // 31/02 digitado: o valor do campo vem vazio
    const apply = () => { // busca de novo: outra aba pode ter salvado enquanto o campo esperava o clique
      const i = issue(iid);
      const fl = db.fields.find((x) => x.id === fid);
      if (!i || !fl || fl.projectId !== i.projectId) return;
      // data impossível ou incompleta não apaga o valor gravado: avisa e volta ao valor gravado. Campo vazio é apagar de propósito
      if (fl.type === 'date' && (incompleta || (raw !== '' && !isDay(raw)))) { warnSemRepetir(MSG_DATA_INCOMPLETA); return render(); }
      const next = coerceCf(fl, raw);
      if (next === (i.custom[fl.id] ?? '')) return;
      commit(() => {
        setCf(i, fl, raw);
        logAct(i, next === '' ? `limpou o campo "${fl.name}"` : `alterou o campo "${fl.name}" para "${cfValue(i, fl)}"`);
        i.updatedAt = nowIso();
      }, `campo ${fl.name} alterado`);
    };
    later(apply);
    return;
  }
  if (ds.field) {
    const iid = ds.id || currentIssueId();
    if (!issue(iid)) return;
    const field = ds.field;
    const val = el.type === 'checkbox' ? el.checked : el.value;
    const apply = () => {
      const i = issue(iid); // busca de novo: outra aba pode ter salvado enquanto o campo esperava o clique
      if (!i) return;
      if (field === 'title' && !String(val).trim()) return; // título apagado não é gravado: a recusa sai ao sair do campo (ver focusout)
      if (field === 'projectId') { if (val !== i.projectId) { const pn = proj(val)?.name; const filhas = childrenOf(i.id).filter((k) => k.projectId !== val).length; ask({ title: 'Mover tarefa?', message: `${i.key} passará para o projeto ${pn}, com nova chave, e perderá sprint, versão, tarefa pai e os campos que o novo projeto não tem.${filhas ? ` ${plural(filhas, 'subtarefa perderá', 'subtarefas perderão')} esta tarefa como pai.` : ''}`, ok: 'Mover' }).then((ok) => { const cur = issue(iid); if (ok && cur) commit(() => moveToProject(cur, val), 'tarefa movida de projeto', true); else render(); }); } return; }
      if (field === 'done') { commit(() => applyField(i, 'done', val), 'progresso alterado'); return; }
      const labels = { title: 'título alterado', description: 'descrição alterada', status: 'status alterado', priority: 'prioridade alterada', type: 'tipo alterado', assigneeId: 'responsável alterado', sprintId: 'sprint alterada', versionId: 'versão alterada', parentId: 'tarefa pai alterada', labels: 'rótulos alterados', start: 'início alterado', due: 'prazo alterado', estimate: 'estimativa alterada', points: 'pontos alterados' };
      if ((field === 'start' || field === 'due') && val === (i[field] || '')) return; // data igual à gravada: nada a salvar
      if ((field === 'start' || field === 'due') && val && !isDay(val)) { warnSemRepetir('Data inválida: a alteração não foi salva e o campo voltou à data gravada.'); return render(); } // ano com mais de 4 dígitos ou dia que não existe
      if ((field === 'estimate' || field === 'points') && String(val).trim() !== '' && !NUMERO_DIGITADO.test(String(val).trim())) { warn(MSG_NUMERO); return render(); } // volta ao valor gravado
      if (field === 'title' && val.trim().length > TITULO_MAX) { warn(MSG_TITULO_LIMITE); return; } // o texto fica no campo para encurtar
      if (field === 'title') soltarErro('title'); // título gravado: o erro de título vazio não vale mais
      commit(() => applyField(i, field, val), labels[field] || 'alteração');
    };
    later(apply);
    return;
  }
  if (ds.move !== undefined) {
    const i = issue(ds.move);
    if (!i) return;
    if (el.value && sprint(el.value).state === 'closed') { warn('Esta sprint já foi concluída. Escolha outra.'); return render(); }
    return commit(() => { i.sprintId = el.value || null; logAct(i, el.value ? `adicionou à ${sprint(el.value).name}` : 'removeu da sprint'); }, 'tarefa movida de sprint');
  }
  if (ds.newproj !== undefined) {
    const cur = readForm(el.form);
    // o que foi digitado para outro projeto continua guardado: se o usuário voltar, o texto ainda está lá
    ui.modal.defaults = { ...(ui.modal.defaults || {}), ...cur, projectId: el.value, sprintId: '', versionId: '', parentId: '' };
    return render();
  }
  if (ds.wtitle) {
    const pid = ds.wtitle;
    const title = el.value;
    later(() => { // busca a página de novo: outra aba pode ter salvado enquanto o campo esperava
      const pg = db.wiki.find((w) => w.id === pid);
      if (pg) commit(() => { pg.title = title.trim().slice(0, 120) || pg.title; pg.updatedAt = nowIso(); }, 'título da página alterado');
    });
    return;
  }
  if (ds.wproj) {
    const pg = db.wiki.find((w) => w.id === ds.wproj);
    if (pg) commit(() => { pg.projectId = el.value; }, 'projeto da página alterado');
    return;
  }
  if (ds.rep !== undefined) { ui.repSprint = el.value; return render(); }
  if (ds.repTime !== undefined) {
    if (ds.repTime === 'from') ui.timeFrom = el.value;
    else if (ds.repTime === 'to') ui.timeTo = el.value;
    else ui.timeGroup = el.value;
    return render();
  }
  if (el.id === 'import-file' && el.files && el.files[0]) {
    const file = el.files[0];
    el.value = '';
    if (file.size > 20 * 1024 * 1024) { warn('Arquivo grande demais (mais de 20 MB).'); return; }
    file.text().then(importText).catch(() => warn('Não foi possível ler o arquivo.'));
  }
}
document.addEventListener('change', (e) => {
  const alvo = e.target;
  if (alvo && alvo.type === 'date' && alvo.dataset && (alvo.dataset.field || alvo.dataset.cf !== undefined)) return; // data do detalhe ou campo personalizado: o Chrome dispara change a cada segmento (com o foco já fora do campo, em alguns casos); grava-se quando o foco sai (ver focusout)
  onChange(e);
});

/* Título apagado na edição é recusado ao sair do campo, pelo focusout e não só pelo change: se o texto apagado for digitado
   de novo e apagado, o valor volta ao do foco, e o navegador não dispara change. Na criação, o envio já valida. */
document.addEventListener('focusout', (e) => {
  const el = e.target;
  if (el && el.dataset && el.dataset.field === 'title' && ui.modal && ui.modal.type === 'issue' && !el.value.trim()) recusarTituloVazio(el.value);
});

document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.getAttribute('aria-invalid') === 'true') revalidarCampo(el);
  if (el.dataset.wbody !== undefined) {
    const pg = db.wiki.find((w) => w.id === el.dataset.wbody);
    if (pg) {
      if (wikiEditId !== pg.id) { snapshot('texto da wiki'); wikiEditId = pg.id; } // um Ctrl+Z desfaz a digitação inteira, não só a última tecla
      pg.body = el.value;
      pg.updatedAt = nowIso();
      save();
      const prev = $('#wiki-prev');
      if (prev) prev.innerHTML = md(pg.body, 2);
    }
    return;
  }
  if (ui.modal && ui.modal.type === 'new' && el.name && el.form && el.form.dataset.form === 'issue') { // o que for digitado na tarefa nova fica em defaults e sobrevive a redesenhos
    ui.modal.defaults = { ...(ui.modal.defaults || {}), [el.name]: el.value };
    return;
  }
  if (el.id === 'pal-q') return renderPalette(el.value);
  if (el.id === 'f-q') { ui.q = el.value; ui.page = 1; return render(); }
  if (el.id && DRAFT_IDS.includes(el.id)) { ui.drafts[el.id] = el.value; }
});

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (ui.modal && ui.modal.type === 'confirm') return;
    return guardUnsent(() => openModal({ type: 'palette' }));
  }
  const typing = e.target.closest && e.target.closest(TYPING_SEL);
  if ((e.ctrlKey || e.metaKey) && !typing && !ui.modal) {
    const tecla = e.key.toLowerCase();
    if (tecla === 'z' && !e.shiftKey) { e.preventDefault(); return undo(); }
    if ((tecla === 'z' && e.shiftKey) || (tecla === 'y' && !e.shiftKey)) { e.preventDefault(); return redo(); }
  }
  if (e.key === 'Escape' && ui.modal) {
    e.preventDefault();
    const ativo = document.activeElement; // data digitada no detalhe ou no campo personalizado é gravada ao sair do campo, antes de o diálogo fechar
    if (ativo && ativo.type === 'date' && ativo.dataset && (ativo.dataset.field || ativo.dataset.cf !== undefined)) ativo.blur();
    closeModal(); return;
  }
  if ((e.key === 'Tab' || e.key === 'Enter') && e.target && e.target.type === 'date' && e.target.dataset && (e.target.dataset.field || e.target.dataset.cf !== undefined)) {
    // data do detalhe ou campo personalizado: Enter e Tab gravam o que foi digitado. O Tab leva o foco ao campo seguinte, porque o Chrome
    // mandaria o foco para o ícone do calendário, que está dentro do próprio campo (e não sairia dele).
    const campo = e.target;
    if (campo.validity && campo.validity.badInput) { // data incompleta ou inválida (ex.: 31/02): não grava, e o foco fica no campo
      e.preventDefault();
      warn(MSG_DATA_INCOMPLETA);
      return;
    }
    onChange({ target: campo });
    if (e.key === 'Enter') return;
    e.preventDefault();
    const pos = $$(FOCUSABLE, $('#modal-box') || document).indexOf(campo);
    const dir = e.shiftKey ? -1 : 1;
    setTimeout(() => { // a gravação roda antes deste passo e redesenha o diálogo; o foco vai para o campo vizinho nele
      const agora = $$(FOCUSABLE, $('#modal-box') || document);
      if (agora.length) agora[(pos + dir + agora.length) % agora.length].focus();
    }, 0);
    return;
  }
  if (e.key === 'Tab' && ui.modal) { trapTab(e); return; }
  if (e.target.id === 'pal-q') {
    if (e.key === 'Enter') {
      const first = $('#pal-res button[data-act="open"]');
      if (first) first.click();
      return;
    }
    if (e.key === 'ArrowDown') { const first = $('#pal-res button[data-act="open"]'); if (first) { e.preventDefault(); first.focus(); } }
    return;
  }
  if (!atalhosUmaTecla || ui.modal || typing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'c') {
    e.preventDefault();
    openModal({ type: 'new', defaults: ui.project !== 'all' ? { projectId: ui.project } : {} });
  } else if (e.key === '/') {
    e.preventDefault();
    if (ui.view === 'lista') { const q = $('#f-q'); if (q) q.focus(); }
    else openModal({ type: 'palette' });
  }
});
document.addEventListener('keydown', (e) => {
  // setas na lista de resultados da busca
  if (!ui.modal || ui.modal.type !== 'palette') return;
  const btn = e.target.closest && e.target.closest('#pal-res button');
  if (!btn || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
  e.preventDefault();
  const all = $$('#pal-res button[data-act="open"]');
  const k = all.indexOf(btn);
  const next = all[e.key === 'ArrowDown' ? k + 1 : k - 1];
  if (next) next.focus();
  else if (e.key === 'ArrowUp') $('#pal-q').focus();
});

/* Arrastar e soltar (Quadro, Backlog e sprints) */
document.addEventListener('dragstart', (e) => {
  const el = e.target.closest('[data-drag]');
  if (!el) return;
  e.dataTransfer.setData('text/plain', el.dataset.drag);
  e.dataTransfer.effectAllowed = 'move';
  el.classList.add('dragging');
});
document.addEventListener('dragend', () => {
  $$('.dragging, .drop-over').forEach((n) => n.classList.remove('dragging', 'drop-over'));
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
    if (i.status !== z.dataset.dropStatus) commit(() => setStatus(i, z.dataset.dropStatus), 'status alterado');
    return;
  }
  if (z.dataset.dropSprint !== undefined) {
    const sid = z.dataset.dropSprint || null;
    if (sid && sprint(sid).projectId !== i.projectId) { warn('A sprint pertence a outro projeto.'); return; }
    if (sid && sprint(sid).state === 'closed') { warn('Esta sprint já foi concluída.'); return; }
    if (sid === i.sprintId) return;
    commit(() => { i.sprintId = sid; logAct(i, sid ? `adicionou à ${sprint(sid).name}` : 'voltou ao backlog'); }, 'tarefa movida de sprint');
  }
});

/* Outra aba salvou os dados: recarrega. Se houver um campo em edição, espera ele sair do foco. */
window.addEventListener('storage', (e) => {
  if (e.key !== KEY || !e.newValue) return;
  let fresh = null;
  try { fresh = normalizeDb(JSON.parse(e.newValue)); } catch (_) { fresh = null; }
  if (!fresh) return;
  db = fresh;
  IX = null;
  esquecerDesfazer(); // um desfazer ou refazer aqui devolveria um estado de antes da gravação da outra aba, apagando-a
  pendingRaw = null; // os dados salvos agora são legíveis
  if (document.activeElement && document.activeElement.matches && document.activeElement.matches('input, textarea, select')) remotePending = true;
  else render();
});
// Gantt: a barra focada por Tab fica inteira na parte visível (entre a coluna de tarefas presa e a borda direita).
// O navegador só rola quando a barra some por completo, então uma barra que aparece só em parte ficaria assim
document.addEventListener('focusin', (e) => {
  const barra = e.target && e.target.closest ? e.target.closest('.g-track > *') : null;
  const g = barra ? barra.closest('.gantt') : null;
  const coluna = g && g.querySelector('.grow-row .g-label');
  // só o foco por teclado rola o Gantt: o clique com o mouse não pode mudar a rolagem (a barra já abre a tarefa pelo clique)
  if (!coluna || !e.target.matches(':focus-visible')) return;
  const b = barra.getBoundingClientRect();
  const ini = coluna.getBoundingClientRect().right + 8; // borda da coluna mais uma folga
  const fim = g.getBoundingClientRect().left + g.clientLeft + g.clientWidth - 8; // borda direita visível
  const cabe = b.width <= fim - ini;
  // barra que cabe aparece inteira; a que não cabe mostra o começo
  if (b.left < ini || (!cabe && b.right > fim)) g.scrollLeft += b.left - ini;
  else if (b.right > fim) g.scrollLeft += b.right - fim;
});
// Gantt: o cabeçalho de dias acompanha a rolagem da área (ou da janela, sem rolagem própria) e o tamanho da janela (ver atualizaCabecalhoGantt)
document.addEventListener('scroll', (e) => { if (e.target === document || (e.target && e.target.id === 'main')) atualizaCabecalhoGantt(); }, true);
window.addEventListener('resize', atualizaCabecalhoGantt);
document.addEventListener('focusin', (e) => { if (e.target && e.target.closest && e.target.closest('.gantt')) revelaSobCabecalhoGantt(e.target); });
document.addEventListener('focusout', (e) => {
  if (e.target && e.target.dataset && e.target.dataset.wbody !== undefined) wikiEditId = null; // ao sair da wiki, a próxima digitação vira outro desfazer
  const campo = e.target;
  if (campo && campo.type === 'date' && campo.dataset && (campo.dataset.field || campo.dataset.cf !== undefined)) { // data do detalhe ou campo personalizado: grava quando o foco realmente sai do campo
    setTimeout(() => {
      if (document.activeElement === campo) return; // o foco continua no campo: não é uma saída
      if (campo.dataset.field && campo.validity && campo.validity.badInput) { warn(MSG_DATA_INCOMPLETA); return; }
      onChange({ target: campo }); // campo personalizado com data incompleta: onChange avisa e mantém o valor gravado
    }, 0);
  }
  if (!remotePending) return;
  remotePending = false;
  setTimeout(render, 0);
});
/* Sistema mudou de claro para escuro (ou o inverso): sem escolha da pessoa nesta aba, o app acompanha e o rótulo do botão é atualizado.
   Confere data-theme e não o armazenamento: com o armazenamento bloqueado, ler localStorage lança erro e o botão ficava com o rótulo errado. */
window.matchMedia && matchMedia('(prefers-color-scheme: dark)').addEventListener && matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!document.documentElement.dataset.theme) applyTheme(null); });

/* ---------- Início ---------- */
initTheme();
restauraVisao();
{
  const loaded = load();
  db = loaded.db;
  ui.recovered = loaded.recovered || null;
  if (loaded.unavailable) warn('Este navegador não permite salvar dados. As alterações valem apenas até a página ser fechada.');
  render();
  if (loaded.blocked) warn('Os dados salvos estão ilegíveis e não há espaço para guardar uma cópia. Nada será gravado por cima deles. Libere espaço e recarregue a página, ou use Administração → Baixar dados ilegíveis.');
  else if (ui.recovered) notify('Os dados salvos estavam ilegíveis. O texto original foi guardado: veja em Administração.', { label: 'Abrir Administração', run: () => { ui.view = 'admin'; render(); gravaVisao(); } });
  if (loaded.avisos && loaded.avisos.length) warn(`Datas com problema nos dados salvos: ${resumoAvisos(loaded.avisos)}`);
}
