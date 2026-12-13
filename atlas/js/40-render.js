'use strict';
/* Atlas · 40 render: desenha cabeçalho, barra lateral, visão e diálogo; devolve o foco ao mesmo controle;
   e cuida de exportações, importação e recuperação. */

function renderChrome() {
  $('#sel-project').innerHTML = `<option value="all" ${ui.project === 'all' ? 'selected' : ''}>Todos os projetos</option>` +
    flatProjects().map((p) => `<option value="${esc(p.id)}" ${p.id === ui.project ? 'selected' : ''}>${'— '.repeat(depth(p))}${esc(p.key)} · ${esc(p.name)}</option>`).join('');
  $('#sel-me').innerHTML = activeUsers(db.meId).map((u) => `<option value="${esc(u.id)}" ${u.id === db.meId ? 'selected' : ''}>${esc(u.name)}</option>`).join('');
  const nav = VIEWS.map(([v, l]) => `<button type="button" class="nav-item" data-act="view" data-view="${v}" ${ui.view === v ? 'aria-current="page"' : ''}>${l}</button>`).join('');
  const saved = db.queries.length ? `<p class="side-h" id="saved-h">Filtros salvos</p>
    <div role="group" aria-labelledby="saved-h" class="side-saved">${db.queries.map((q) => `<div class="row" style="gap:2px;flex-wrap:nowrap">
      <button type="button" class="nav-item" data-act="apply-filter" data-id="${esc(q.id)}" title="${esc(q.name)}"><span class="ellipsis">${esc(q.name)}</span></button>
      <button type="button" class="ghost small danger" data-act="del-filter" data-id="${esc(q.id)}" aria-label="Excluir filtro ${esc(q.name)}">×</button></div>`).join('')}</div>` : '';
  $('#side').innerHTML = `<p class="side-h" id="views-h">Visões</p><div role="group" aria-labelledby="views-h" class="side-views">${nav}</div>${saved}`;
  applyTheme(document.documentElement.dataset.theme || null);
  const pageTitle = VIEWS.find(([v]) => v === ui.view);
  document.title = `${pageTitle ? pageTitle[1] + ' · ' : ''}Atlas`;
}

/* Descarta filtros e seleções que apontam para algo que não existe mais ou está fora do escopo */
function sanitizeUi() {
  if (ui.fSprint && ui.fSprint !== 'none' && !db.sprints.some((s) => s.id === ui.fSprint && inScope(s.projectId))) ui.fSprint = '';
  if (ui.fAssignee && ui.fAssignee !== 'none' && !user(ui.fAssignee)) ui.fAssignee = '';
  if (ui.repSprint && !sprint(ui.repSprint)) ui.repSprint = '';
  if (!['active', 'all', 'none'].includes(ui.boardSprint) && !sprint(ui.boardSprint)) ui.boardSprint = 'active';
  if (ui.wikiId && !db.wiki.some((w) => w.id === ui.wikiId)) ui.wikiId = null;
  if (!VIEW_FN[ui.view]) ui.view = 'painel';
  if (!ui.page || ui.page < 1) ui.page = 1;
  for (const id of [...ui.sel]) if (!issue(id)) ui.sel.delete(id);
  if (ui.project !== 'all' && !proj(ui.project)) ui.project = 'all';
}

/* Visão ativa: a última escolhida pela pessoa fica salva e volta ao recarregar. Sem valor salvo, ou com valor que não é uma visão, abre o Painel */
function restauraVisao() {
  let salva = null;
  try { salva = localStorage.getItem(KEY_VIEW); } catch (_) { salva = null; }
  if (VIEWS.some(([v]) => v === salva)) ui.view = salva;
}
/* Só as ações de troca de visão gravam (barra lateral, filtro salvo, aviso de dados ilegíveis), e só depois do render(): uma visão que falha ao desenhar não fica salva. Não grava no render(): um redesenho causado por dados de outra aba não regrava a visão escolhida lá */
function gravaVisao() {
  try { localStorage.setItem(KEY_VIEW, ui.view); } catch (_) { /* sem armazenamento: vale só nesta aba */ }
}

/* Gantt: ao abrir a visão, o trecho de hoje fica no centro da faixa; ao redesenhar a mesma visão com a mesma régua de datas, a rolagem horizontal fica onde estava */
function prendeGantt(esquerda, inicioAntes) {
  const g = $('#main .gantt');
  const hoje = $('#main .g-today');
  if (!g) return;
  // a régua começa no primeiro dia do período: se outro projeto mudou esse dia, a rolagem antiga deixaria o hoje atrás da coluna presa
  if (esquerda != null && inicioAntes === g.dataset.inicio) g.scrollLeft = esquerda;
  else if (hoje) {
    // a coluna de tarefas (sticky) cobre o começo da faixa: o centro da parte visível fica em (largura + coluna) / 2
    const coluna = g.querySelector('.g-label');
    const colunaW = coluna ? coluna.offsetWidth : 0;
    g.scrollLeft = Math.max(0, hoje.offsetLeft - (g.clientWidth + colunaW) / 2);
  }
  atualizaCabecalhoGantt();
}

/* Gantt: o cabeçalho de dias fica no topo da área que rola. Um sticky não serve aqui, porque o .gantt rola na horizontal e o prenderia a si mesmo.
   Então a posição vertical é recalculada a cada rolagem: o cabeçalho desce dentro da caixa até a borda de cima da área visível, sem sair da caixa */
function atualizaCabecalhoGantt() {
  const g = $('#main .gantt');
  const cabeca = g && g.querySelector('.g-head');
  if (!g || !cabeca) return;
  const main = $('#main');
  const topo = main.scrollHeight > main.clientHeight ? main.getBoundingClientRect().top + main.clientTop : 0; // área que rola; sem rolagem própria, é a janela
  const base = g.getBoundingClientRect().top + g.clientTop; // topo do cabeçalho sem deslocamento
  const maximo = Math.max(0, g.clientHeight - cabeca.offsetHeight);
  g.style.setProperty('--g-cab-y', `${Math.min(Math.max(0, topo - base), maximo)}px`);
}

/* Gantt: um controle focado que ficou atrás do cabeçalho de dias desce a área de rolagem até ficar 8 px abaixo dele. O scroll-padding (CSS) faz o navegador
   fazer isso ao focar por Tab; este reforço cobre o foco por script e os casos em que o navegador não rola um controle que já aparece em parte */
function revelaSobCabecalhoGantt(el) {
  const g = el.closest('.gantt');
  const cabeca = g && g.querySelector('.g-head');
  if (!cabeca) return;
  atualizaCabecalhoGantt();
  const r = el.getBoundingClientRect();
  const c = cabeca.getBoundingClientRect();
  if (r.top >= c.bottom || r.bottom <= c.top) return; // fora da faixa do cabeçalho: nada escondido
  const descer = c.bottom + 8 - r.top;
  const main = $('#main');
  if (main.scrollHeight > main.clientHeight) main.scrollTop -= descer; // no computador rola o #main
  else window.scrollBy(0, -descer); // no celular a janela rola
}

function render() {
  sanitizeUi();
  const main = $('#main');
  const active = document.activeElement;
  const inApp = !!(active && active !== document.body && active.closest && active.closest('#main, #modal-box, #side, #top'));
  const key = inApp ? fkeyOf(active) : '';
  const fallbackId = ui.focusFallback; // campo que recebe o foco se o controle atual sumir (ex.: lançamento de tempo removido)
  ui.focusFallback = null;
  const sel = inApp && active && typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd] : null;
  const mesmaVisao = main.dataset.view === ui.view;
  const scroll = mesmaVisao ? main.scrollTop : 0;
  const gantt = mesmaVisao ? main.querySelector('.gantt') : null;
  const ganttEsquerda = gantt ? gantt.scrollLeft : null;
  const ganttInicio = gantt ? gantt.dataset.inicio : null;
  renderChrome();
  main.innerHTML = VIEW_FN[ui.view]();
  main.dataset.view = ui.view;
  main.scrollTop = scroll;
  if (ui.view === 'gantt') prendeGantt(ganttEsquerda, ganttInicio);
  renderModal();
  if (ui.focusPending) {
    ui.focusPending = false;
    const el = ui.modal ? $('#modal-box [data-autofocus]') : null;
    if (el) el.focus();
  } else if (key) {
    const el = findByKey(key);
    if (el) {
      el.focus();
      if (sel && el.setSelectionRange) { try { el.setSelectionRange(sel[0], sel[1]); } catch (_) { /* tipo sem seleção */ } }
    } else if (ui.modal) { // o controle sumiu: o foco vai para o campo indicado, ou para o primeiro controle do diálogo
      const first = (fallbackId && document.getElementById(fallbackId)) || $$(FOCUSABLE, $('#modal-box'))[0];
      if (first) first.focus();
    } else {
      main.focus();
    }
  }
}

/* ---------- Exportações ---------- */
function download(name, mime, content) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type: mime }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
}
/* CSV para planilhas em pt-BR: ponto e vírgula, decimal com vírgula, BOM, e células de fórmula neutralizadas */
/* Número escrito como texto (ex.: -3 ou 12,5) não vira fórmula: não recebe a aspa de neutralização */
const CSV_NUMBER = /^-?\d+(,\d+)?$/;
const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s) && !CSV_NUMBER.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};
const csvDec = (n) => fmtN(n);
function exportCsv() {
  const list = sortedIssues();
  const cfs = flatProjects().filter((p) => inScope(p.id)).flatMap((p) => fieldsOf(p.id));
  const head = ['Chave', 'Projeto', 'Tipo', 'Título', 'Status', 'Prioridade', 'Responsável', 'Sprint', 'Início', 'Prazo', 'Progresso', 'Horas', 'Pontos', 'Rótulos',
    ...cfs.map((f) => `${proj(f.projectId)?.key} · ${f.name}`)];
  const lines = list.map((i) => [
    i.key, proj(i.projectId)?.name || '', i.type, i.title, i.status, i.priority, userName(i.assigneeId), sprint(i.sprintId)?.name || '',
    i.start, i.due, progressOf(i) + '%', csvDec(spentOf(i.id)), i.points == null ? '' : csvDec(i.points), i.labels.join(' '),
    ...cfs.map((f) => cfCsv(i, f)),
  ].map(csvCell).join(';'));
  download('atlas-tarefas.csv', 'text/csv;charset=utf-8', '﻿' + [head.map(csvCell).join(';'), ...lines].join('\n'));
}
/* Valor de campo personalizado no CSV: número com vírgula decimal; vazio se a tarefa não é do projeto do campo */
function cfCsv(i, f) {
  if (i.projectId !== f.projectId || !i.custom) return '';
  const v = i.custom[f.id];
  if (v == null || v === '') return '';
  return f.type === 'number' ? cfNumText(v) : String(v); // o mesmo número guardado, com vírgula, sem arredondar
}
function exportTimeCsv() {
  const rows = timeRows().sort((a, b) => a.date.localeCompare(b.date));
  const head = ['Data', 'Chave', 'Tarefa', 'Projeto', 'Pessoa', 'Horas', 'Comentário'];
  const lines = rows.map((t) => {
    const i = issue(t.issueId);
    return [t.date, i.key, i.title, proj(i.projectId)?.name || '', userName(t.userId), csvDec(t.hours), t.comment].map(csvCell).join(';');
  });
  download('atlas-tempo.csv', 'text/csv;charset=utf-8', '﻿' + [head.map(csvCell).join(';'), ...lines].join('\n'));
}
function exportJson() {
  download(`atlas-backup-${today()}.json`, 'application/json', JSON.stringify(db, null, 2));
}

/* ---------- Importação e recuperação ---------- */
function replaceDb(d, label) {
  commit(() => {
    db = d;
    ui.project = 'all'; ui.modal = null; ui.wikiId = null; ui.sel.clear(); ui.drafts = {};
  }, label, true);
}
function importText(text) {
  let d = null;
  recusasDados = []; avisosDados = []; // a validação de um arquivo anterior não vale para este
  try { d = normalizeDb(JSON.parse(text), true); } catch (_) { d = null; }
  if (!d && recusasDados.length) { warn(`Arquivo recusado: ${resumoAvisos(recusasDados)} Nada foi alterado.`); return; }
  if (!d) { warn('Arquivo inválido. Use um backup JSON exportado pelo Atlas. Nada foi alterado.'); return; }
  replaceDb(d, 'importação de dados');
  if (avisosDados.length) warn(`Datas ajustadas na importação: ${resumoAvisos(avisosDados)}`);
}
/* Cópia de dados ilegíveis: baixa o texto original para conferir ou corrigir (depois, Importar JSON) */
function downloadBackup(key, n) {
  let raw = null;
  try { raw = localStorage.getItem(key); } catch (_) { raw = null; }
  if (raw == null) { warn('Esta cópia não está mais guardada.'); return; }
  download(`atlas-copia-anterior-${n}.json`, 'application/json', raw);
}
