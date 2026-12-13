'use strict';
/* Atlas · 30 diálogos: modal de tarefa, nova tarefa, busca (Ctrl+K), confirmações e formulários de diálogo.
   Foco: entra no diálogo ao abrir, fica preso nele enquanto aberto (fundo fica inert) e volta ao gatilho ao fechar. */

/* Identidade de um controle entre renderizações: permite devolver o foco ao mesmo campo depois de redesenhar */
function fkeyOf(el) {
  if (!el || el.nodeType !== 1 || el === document.body) return ''; // o corpo da página não é um controle
  const attrs = Array.from(el.attributes).filter((a) => a.name.startsWith('data-') || a.name === 'id' || a.name === 'name')
    .map((a) => `${a.name}=${a.value}`);
  // o formulário dono entra na chave: "name" repetido ou botões sem atributos em formulários diferentes não se confundem
  const form = el.form && el.form.dataset ? el.form.dataset.form : '';
  if (form) attrs.unshift(`form=${form}`);
  // a barra do Gantt e o título da mesma tarefa têm o mesmo data-act e data-id: a área separa os dois, para o foco voltar à barra
  if (el.closest('.g-track')) attrs.unshift('area=gantt-barras');
  return `${el.tagName}|${attrs.join('&')}`;
}
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
/* Com um diálogo aberto, a busca fica dentro dele: o fundo está inert, e a Lista atrás pode ter um controle de mesma chave */
function findByKey(key, root = ui.modal ? $('#modal-box') : document) {
  if (!key || !root) return null;
  return $$(FOCUSABLE, root).find((el) => fkeyOf(el) === key) || null;
}
/* Campo redesenhado perde a posição do cursor: ao devolver o foco, o cursor vai para o fim do texto */
function caretToEnd(el) {
  try { if (typeof el.setSelectionRange === 'function' && typeof el.value === 'string') el.setSelectionRange(el.value.length, el.value.length); } catch (_) { /* tipo sem seleção, como data e número */ }
}
function focusKey(key, root) {
  const el = findByKey(key, root);
  if (el) { el.focus(); caretToEnd(el); return true; }
  return false;
}
/* Sem a tecla de antes, o foco volta ao diálogo que ficou aberto: primeiro ao campo que tem texto digitado,
   depois ao campo inicial. O botão Fechar só recebe o foco se não houver outro controle. */
function focusDialogFallback() {
  const box = $('#modal-box');
  if (!box) return false;
  const withText = ['c-text', 't-h', 't-c', 'rel-key'].map((id) => box.querySelector(`#${id}`)).find((el) => el && String(el.value).trim() !== '');
  const target = withText || box.querySelector('[data-autofocus]') || $$(FOCUSABLE, box).find((el) => el.getAttribute('data-act') !== 'close') || $$(FOCUSABLE, box)[0];
  if (target) { target.focus(); caretToEnd(target); return true; }
  return false;
}

/* Campo inválido: o controle ganha aria-invalid="true" e aria-describedby apontando para a mensagem. A mensagem fica
   logo depois de `ancora` (em geral o rótulo), mas fora dele, para não entrar no nome do campo. */
function marcarErro(controle, idErro, msg, ancora) {
  let aviso = document.getElementById(idErro);
  if (!aviso) {
    aviso = document.createElement('p');
    aviso.id = idErro;
    aviso.className = 'erro-campo';
    (ancora || controle).after(aviso);
  }
  aviso.textContent = msg;
  controle.setAttribute('aria-invalid', 'true');
  const ids = (controle.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
  if (!ids.includes(idErro)) controle.setAttribute('aria-describedby', [...ids, idErro].join(' '));
}
/* Tira a marcação do campo. A mensagem só sai quando nenhum campo a usa mais (datas compartilham uma mensagem). */
function desmarcarErro(controle, idErro) {
  controle.removeAttribute('aria-invalid');
  const ids = (controle.getAttribute('aria-describedby') || '').split(/\s+/).filter((x) => x && x !== idErro);
  if (ids.length) controle.setAttribute('aria-describedby', ids.join(' '));
  else controle.removeAttribute('aria-describedby');
  if (!document.querySelector(`[aria-describedby~="${idErro}"]`)) {
    const aviso = document.getElementById(idErro);
    if (aviso) aviso.remove();
  }
}
/* Erros de campo do diálogo aberto ficam em ui.modal.erros (nome do controle -> { idErro, msg, ancora, valor }). render()
   refaz o formulário, então reaplicarErros() devolve a marcação depois de cada redesenho. Saem na correção, no salvamento
   ou ao fechar o diálogo, porque o estado vai junto com ui.modal. */
function guardarErro(nome, erro) {
  if (ui.modal) ui.modal.erros = { ...(ui.modal.erros || {}), [nome]: erro };
}
function soltarErro(nome) {
  if (!ui.modal || !ui.modal.erros || !(nome in ui.modal.erros)) return;
  const erros = { ...ui.modal.erros };
  delete erros[nome];
  ui.modal.erros = erros;
}
function reaplicarErros() {
  const m = ui.modal;
  const box = $('#modal-box');
  if (!m || !m.erros || !box) return;
  const achar = (nome) => box.querySelector(`[name="${nome}"], [data-field="${nome}"]`);
  for (const [nome, e] of Object.entries(m.erros)) {
    const controle = achar(nome);
    const ancora = achar(e.ancora);
    if (!controle || !ancora) continue;
    if (e.valor !== undefined) controle.value = e.valor; // título da edição volta com o texto pendente, não com o gravado
    marcarErro(controle, e.idErro, e.msg, ancora.closest('label'));
  }
}

/* Estado de diálogo e rascunhos */
let lastKey = ''; // controle que tinha o foco antes de abrir o diálogo
const DRAFT_IDS = ['c-text', 't-h', 't-d', 't-c', 'rel-key', 'rel-type'];
/* Texto digitado e não enviado no modal de tarefa (data e tipo de relação têm valor padrão, então não contam) */
function dirtyDrafts() {
  return DRAFT_IDS.some((id) => ui.drafts[id] && String(ui.drafts[id]).trim() && !['t-d', 'rel-type'].includes(id));
}
function openModal(state) {
  if (!ui.modal) lastKey = fkeyOf(document.activeElement);
  ui.modal = state;
  ui.focusPending = true;
  render();
}
/* Campos da tarefa nova que contam como texto digitado (os selects têm valor padrão, então não contam) */
const NEW_TEXT_KEYS = ['title', 'description', 'labels', 'start', 'due', 'estimate', 'points'];
/* Há texto não enviado no diálogo aberto: uma tarefa nova ainda não criada, ou comentário e tempo de uma tarefa */
function hasUnsent() {
  const m = ui.modal;
  if (!m) return false;
  if (m.type === 'issue') return dirtyDrafts();
  if (m.type === 'new') {
    const d = m.defaults || {};
    return Object.keys(d).some((k) => (NEW_TEXT_KEYS.includes(k) || k.startsWith('cf_')) && String(d[k] ?? '').trim() !== '');
  }
  return false;
}
/* Antes de trocar ou fechar o diálogo: se houver texto não enviado, pergunta. `next` só roda se puder seguir. */
function guardUnsent(next, title = 'Descartar rascunho?', ok = 'Descartar') {
  if (!hasUnsent()) return next();
  const message = ui.modal.type === 'new'
    ? 'A tarefa nova ainda não foi criada. Se continuar, o texto será perdido.'
    : 'Há texto não enviado nesta tarefa (comentário, tempo ou relação). Se continuar, o texto será perdido.';
  return ask({ title, message, ok, danger: true }).then((yes) => { if (yes) { ui.drafts = {}; next(); } });
}
function closeModal(force = false) {
  if (!ui.modal) return;
  if (ui.modal.type === 'confirm') return ui.modal.finish(false);
  if (!force && hasUnsent()) return guardUnsent(() => closeModal(true));
  const key = lastKey;
  ui.modal = null;
  ui.drafts = {};
  lastKey = '';
  render();
  if (!focusKey(key)) { const h = $('#main h1'); if (h) { $('#main').focus(); } }
}
/* Pergunta antes de agir (substitui confirm). Devolve uma promessa com true ou false. */
function ask(opts) {
  return new Promise((resolve) => {
    const prev = ui.modal;
    const key = fkeyOf(document.activeElement) || lastKey;
    ui.modal = Object.assign({ type: 'confirm', ok: 'Confirmar', cancel: 'Cancelar', danger: false }, opts, {
      finish: (v) => {
        ui.modal = prev;
        ui.focusPending = false;
        render();
        if (!focusKey(key) && prev) focusDialogFallback();
        resolve(v);
      },
    });
    ui.focusPending = true;
    render();
  });
}
/* Pede um texto (substitui prompt). Devolve o texto ou null. */
function askText(opts) {
  return new Promise((resolve) => {
    const prev = ui.modal;
    const key = fkeyOf(document.activeElement) || lastKey;
    ui.modal = Object.assign({ type: 'textask', ok: 'Salvar', cancel: 'Cancelar', value: '' }, opts, {
      finish: (v) => {
        ui.modal = prev;
        ui.focusPending = false;
        render();
        focusKey(key);
        resolve(v);
      },
    });
    ui.focusPending = true;
    render();
  });
}

/* Foco preso no diálogo aberto */
function trapTab(e) {
  const box = $('#modal-box');
  const els = $$(FOCUSABLE, box);
  if (!els.length) return;
  const first = els[0]; const last = els[els.length - 1];
  if (e.shiftKey && (document.activeElement === first || !box.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && (document.activeElement === last || !box.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
}

/* Controle de campo personalizado. `attrs` (já com escape) liga o controle: data-cf no modal da tarefa, name na criação. */
function cfControl(fl, value, attrs) {
  const v = value == null ? '' : String(value);
  if (fl.type === 'list') {
    return `<select ${attrs}><option value="">—</option>${fl.options.map((o) => `<option value="${esc(o)}" ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  }
  if (fl.type === 'number') return `<input type="number" step="any" ${attrs} value="${esc(v)}">`;
  if (fl.type === 'date') return `<input type="date" ${attrs} value="${esc(v)}">`;
  return `<input ${attrs} maxlength="500" value="${esc(v)}">`;
}

/* ---------- Tarefa ---------- */
function issueModalHtml(i) {
  const p = proj(i.projectId);
  const kids = childrenOf(i.id);
  const kidsDone = kids.filter((x) => !isOpen(x)).length;
  const rels = relationsOf(i);
  const times = (idx().time.get(i.id) || []).slice().sort((a, b) => b.date.localeCompare(a.date));
  const comments = idx().comments.get(i.id) || [];
  // A seção "Comentários" é h4: os títulos de cada comentário seguem a partir do último título do comentário anterior
  let nivelCom = 4;
  const htmlCom = comments.map((c) => { const bl = mdNivel(c.text, nivelCom); nivelCom = bl.ultimo; return bl.html; });
  const acts = (idx().activity.get(i.id) || []).slice(0, 25);
  const sprints = db.sprints.filter((s) => s.projectId === i.projectId && (s.state !== 'closed' || s.id === i.sprintId));
  const versions = db.versions.filter((v) => v.projectId === i.projectId);
  const parents = db.issues.filter((x) => x.projectId === i.projectId && x.id !== i.id);
  const spent = spentOf(i.id);
  const pr = progressOf(i);
  const hasKids = kids.length > 0;
  const notaProgresso = i.status === 'Concluído' ? ' (tarefa concluída)' : (hasKids ? ' (vem das subtarefas)' : '');
  const d = ui.drafts;
  const pn = (id) => (id ? userName(id) : '—');
  const label = (text, control) => `<label class="field"><span>${text}</span>${control}</label>`;
  const selectOf = (field, arr, cur, empty) => `<select data-field="${field}" data-id="${esc(i.id)}">${optHtml(arr, cur, empty)}</select>`;
  const refLink = (o) => `<button type="button" class="link-btn" data-act="open" data-id="${esc(o.id)}"><span class="key">${esc(o.key)}</span> ${esc(o.title)}</button>`;
  const projOpts = flatProjects().map((x) => [x.id, `${'— '.repeat(depth(x))}${x.key} · ${x.name}`]);

  return `
    <h2 id="modal-title" class="sr">${esc(i.key)} · ${esc(i.title)}</h2>
    <div class="m-head">
      <span class="key">${esc(i.key)}</span>
      <span class="pill plain">${esc(i.type)}</span>
      ${statusPill(i.status)}
      <div class="grow"></div>
      <button type="button" class="ghost small" data-act="new-sub" data-id="${esc(i.id)}">+ Subtarefa</button>
      <button type="button" class="ghost small" data-act="clone" data-id="${esc(i.id)}">Duplicar</button>
      <button type="button" class="ghost small danger" data-act="delete-issue" data-id="${esc(i.id)}">Excluir</button>
      <button type="button" class="ghost small" data-act="close" aria-label="Fechar">✕</button>
    </div>
    <div class="m-body">
      <div class="m-main">
        ${label('Título', `<input class="title-input" data-field="title" data-id="${esc(i.id)}" value="${esc(i.title)}" data-autofocus>`)}
        <div class="crumb">${esc(p ? p.name : '')}${i.parentId && issue(i.parentId) ? ` · Tarefa pai: ${refLink(issue(i.parentId))}` : ''}</div>

        <h4>Descrição</h4>
        ${label('Texto (Markdown)', `<textarea data-field="description" data-id="${esc(i.id)}" rows="4" placeholder="Descreva a tarefa">${esc(i.description)}</textarea>`)}
        <div class="md">${md(i.description, 4)}</div>

        <h4>Subtarefas (${kidsDone}/${kids.length})</h4>
        <div class="rows">${kids.map((k) => `<div class="row-i">${refLink(k)} ${statusPill(k.status)}</div>`).join('') || '<p class="muted small">Nenhuma subtarefa.</p>'}</div>

        <h4>Relações (${rels.length})</h4>
        <div class="rows">${rels.map((r) => `<div class="row-i">
            <span class="muted">${esc(r.label)}</span> ${refLink(r.other)}
            ${r.removable ? `<button type="button" class="ghost small danger" data-act="rm-rel" data-id="${esc(i.id)}" data-idx="${r.idx}" aria-label="Remover relação com ${esc(r.other.key)}">Remover</button>` : ''}
          </div>`).join('') || '<p class="muted small">Nenhuma relação.</p>'}</div>
        <div class="inline">
          <label class="sr" for="rel-type">Tipo de relação</label>
          <select id="rel-type">${Object.entries(REL).map(([k, v]) => `<option value="${k}" ${d['rel-type'] === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select>
          <label class="sr" for="rel-key">Chave da outra tarefa</label>
          <input id="rel-key" placeholder="Chave, ex.: ${esc(p ? p.key : 'WEB')}-3" value="${esc(d['rel-key'] || '')}" autocomplete="off">
          <button type="button" class="ghost" data-act="add-rel" data-id="${esc(i.id)}">Adicionar relação</button>
        </div>

        <h4>Tempo registrado · ${fmtH(spent)}</h4>
        ${times.length ? `<div class="table-wrap"><table class="tbl small tempo"><caption class="sr">Lançamentos de tempo</caption><thead><tr><th scope="col">Data</th><th scope="col">Pessoa</th><th scope="col">Horas</th><th scope="col">Comentário</th><th scope="col"><span class="sr">Ação</span></th></tr></thead><tbody>${times.map((t) => `<tr>
            <td>${fmtDate(t.date)}</td><td>${esc(userName(t.userId))}</td><td>${fmtH(t.hours)}</td><td class="wrap-cell comentario">${esc(t.comment)}</td>
            <td><button type="button" class="ghost small danger" data-act="rm-time" data-id="${esc(i.id)}" data-tid="${esc(t.id)}" aria-label="Remover lançamento de ${fmtH(t.hours)} em ${fmtDate(t.date)}">Remover</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted small">Nenhum tempo registrado.</p>'}
        <div class="inline">
          <label class="field" style="max-width:110px"><span>Horas</span><input id="t-h" type="text" inputmode="decimal" autocomplete="off" placeholder="ex.: 1,5" value="${esc(d['t-h'] || '')}"></label>
          <label class="field" style="max-width:160px"><span>Data</span><input id="t-d" type="date" value="${esc(d['t-d'] || today())}"></label>
          <label class="field"><span>Comentário</span><input id="t-c" value="${esc(d['t-c'] || '')}"></label>
          <button type="button" class="ghost" data-act="add-time" data-id="${esc(i.id)}">Registrar tempo</button>
        </div>

        <h4>Comentários (${comments.length})</h4>
        ${comments.map((c, k) => `<div class="comment">
            <div class="muted small">${avatar(c.userId)} ${esc(userName(c.userId))} · ${timeAgo(c.at)}
              <button type="button" class="ghost small danger" data-act="rm-comment" data-id="${esc(i.id)}" data-cid="${esc(c.id)}" aria-label="Excluir comentário de ${esc(userName(c.userId))}">Excluir</button></div>
            <div class="md">${htmlCom[k]}</div></div>`).join('')}
        ${label('Novo comentário (Markdown)', `<textarea id="c-text" rows="3" style="margin-top:8px">${esc(d['c-text'] || '')}</textarea>`)}
        <div style="margin-top:6px"><button type="button" class="primary" data-act="add-comment" data-id="${esc(i.id)}">Comentar</button></div>

        <h4>Histórico</h4>
        <ul class="feed small">${acts.map((a) => `<li><span class="muted">${timeAgo(a.at)} · ${esc(userName(a.userId))}</span> ${esc(a.text)}</li>`).join('') || '<li class="muted">Sem registros.</li>'}</ul>
      </div>

      <div class="m-side">
        ${label('Projeto', selectOf('projectId', projOpts, i.projectId, null))}
        ${label('Tipo', selectOf('type', TYPES.map((x) => [x, x]), i.type, null))}
        ${label('Status', selectOf('status', STATUSES.map((x) => [x, x]), i.status, null))}
        ${label('Prioridade', selectOf('priority', PRIORITIES.map((x) => [x, x]), i.priority, null))}
        ${label('Responsável', selectOf('assigneeId', activeUsers(i.assigneeId).map((u) => [u.id, u.name]), i.assigneeId, 'Sem responsável'))}
        ${label('Sprint', selectOf('sprintId', sprints.map((s) => [s.id, s.name]), i.sprintId || '', 'Backlog'))}
        ${label('Versão', selectOf('versionId', versions.map((v) => [v.id, v.name]), i.versionId || '', 'Nenhuma'))}
        ${label('Tarefa pai', selectOf('parentId', parents.map((x) => [x.id, `${x.key} ${x.title}`]), i.parentId || '', 'Nenhuma'))}
        ${label('Rótulos (separados por vírgula)', `<input data-field="labels" data-id="${esc(i.id)}" value="${esc(i.labels.join(', '))}">`)}
        <div class="field-row">
          ${label('Início', `<input type="date" data-field="start" data-id="${esc(i.id)}" value="${esc(i.start)}">`)}
          ${label('Prazo', `<input type="date" data-field="due" data-id="${esc(i.id)}" value="${esc(i.due)}">`)}
        </div>
        <div class="field-row">
          ${label('Estimativa (horas)', `<input type="text" inputmode="decimal" data-field="estimate" data-id="${esc(i.id)}" value="${i.estimate}">`)}
          ${label('Pontos', `<input type="text" inputmode="decimal" data-field="points" data-id="${esc(i.id)}" value="${i.points ?? ''}">`)}
        </div>
        ${fieldsOf(i.projectId).map((fl) => label(esc(fl.name), cfControl(fl, i.custom && i.custom[fl.id], `data-cf="${esc(fl.id)}" data-id="${esc(i.id)}"`))).join('')}
        ${label(`Progresso: <span data-progress-label>${pr}%</span>${notaProgresso}`, `<input type="range" min="0" max="100" data-field="done" data-id="${esc(i.id)}" value="${pr}" ${hasKids ? 'disabled' : ''} aria-describedby="prog-note">`)}
        <p id="prog-note" class="muted small" style="margin:0">Autor: ${esc(pn(i.reporterId))}<br>Criada em ${fmtDate(localDay(i.createdAt))}<br>Tempo registrado: ${fmtH(spent)}</p>
      </div>
    </div>`;
}

/* ---------- Nova tarefa ---------- */
function newIssueHtml(d) {
  const pid = d.projectId || (ui.project !== 'all' ? ui.project : db.projects[0] && db.projects[0].id);
  const sprints = db.sprints.filter((s) => s.projectId === pid && s.state !== 'closed');
  const versions = db.versions.filter((v) => v.projectId === pid);
  const parents = db.issues.filter((x) => x.projectId === pid);
  const f = (label, control, cls = '') => `<label class="field ${cls}"><span>${label}</span>${control}</label>`;
  return `<h2 id="modal-title" class="sr">Nova tarefa</h2>
    <form data-form="issue" class="form">
      <div class="m-head"><strong aria-hidden="true">Nova tarefa</strong><div class="grow"></div>
        <button type="button" class="ghost small" data-act="close" aria-label="Fechar">✕</button></div>
      <div class="form-grid">
        ${f('Projeto', `<select name="projectId" data-newproj>${projectOptions(pid)}</select>`)}
        ${f('Tipo', `<select name="type">${optHtml(TYPES.map((x) => [x, x]), d.type || 'Tarefa', null)}</select>`)}
        ${f('Título', `<input id="new-title" name="title" value="${esc(d.title || '')}" aria-required="true" data-autofocus>`, 'full')}
        ${f('Descrição (Markdown)', `<textarea name="description" rows="4">${esc(d.description || '')}</textarea>`, 'full')}
        ${f('Prioridade', `<select name="priority">${optHtml(PRIORITIES.map((x) => [x, x]), d.priority || 'Normal', null)}</select>`)}
        ${f('Responsável', `<select name="assigneeId">${optHtml(activeUsers().map((u) => [u.id, u.name]), d.assigneeId || '', 'Sem responsável')}</select>`)}
        ${f('Sprint', `<select name="sprintId">${optHtml(sprints.map((s) => [s.id, s.name]), d.sprintId || '', 'Backlog')}</select>`)}
        ${f('Versão', `<select name="versionId">${optHtml(versions.map((v) => [v.id, v.name]), d.versionId || '', 'Nenhuma')}</select>`)}
        ${f('Tarefa pai', `<select name="parentId">${optHtml(parents.map((x) => [x.id, `${x.key} ${x.title}`]), d.parentId || '', 'Nenhuma')}</select>`)}
        ${f('Rótulos (separados por vírgula)', `<input name="labels" value="${esc(d.labels || '')}" placeholder="frontend, urgente">`)}
        ${f('Início', `<input type="date" name="start" value="${esc(d.start || '')}">`)}
        ${f('Prazo', `<input type="date" name="due" value="${esc(d.due || '')}">`)}
        ${f('Estimativa (horas)', `<input type="text" inputmode="decimal" name="estimate" value="${esc(d.estimate || '')}">`)}
        ${f('Pontos', `<input type="text" inputmode="decimal" name="points" value="${esc(d.points || '')}">`)}
        ${fieldsOf(pid).map((fl) => f(esc(fl.name), cfControl(fl, d['cf_' + fl.id], `name="cf_${esc(fl.id)}"`))).join('')}
      </div>
      <div><button class="primary" type="submit">Criar tarefa</button></div>
    </form>`;
}

/* ---------- Busca rápida (Ctrl+K) ---------- */
function paletteHtml() {
  return `<h2 id="modal-title" class="sr">Buscar tarefa</h2>
    <div class="palette">
      <label class="field"><span class="sr">Buscar tarefa por chave ou título</span>
        <input id="pal-q" placeholder="Buscar tarefa por chave ou título (Enter abre a primeira)" autocomplete="off" data-autofocus></label>
      <div id="pal-res" class="palette-res" aria-live="polite"></div>
    </div>`;
}
function renderPalette(q) {
  const s = normText(q).trim();
  const res = db.issues.filter((i) => !s || normText(`${i.key} ${i.title}`).includes(s)).slice(0, 12);
  const box = $('#pal-res');
  if (!box) return;
  box.innerHTML = res.map((i) => `<div class="row-i">
      <span class="key">${esc(i.key)}</span><span class="grow ellipsis">${issueLink(i)}</span>${statusPill(i.status)}</div>`).join('')
    || '<p class="muted">Nada encontrado.</p>';
}

/* ---------- Pequenos formulários de diálogo ---------- */
function filterDialogHtml() {
  return `<h2 id="modal-title" class="sr">Salvar filtro</h2>
    <form data-form="filter" class="form">
      <h3 id="modal-title-v" aria-hidden="true">Salvar filtro</h3>
      <label class="field"><span>Nome do filtro</span><input name="name" required data-autofocus></label>
      <p class="muted small">Salva o texto da busca, os filtros e a ordenação atuais.</p>
      <div class="dialog-actions"><button type="button" class="ghost" data-act="close">Cancelar</button><button type="submit" class="primary">Salvar</button></div>
    </form>`;
}
function versionDialogHtml(v) {
  return `<h2 id="modal-title" class="sr">Editar versão ${esc(v.name)}</h2>
    <form data-form="version-edit" data-id="${esc(v.id)}" class="form">
      <h3 aria-hidden="true">Editar versão</h3>
      <label class="field"><span>Nome</span><input name="name" value="${esc(v.name)}" required data-autofocus></label>
      <label class="field"><span>Entrega</span><input name="due" type="date" value="${esc(v.due)}"></label>
      <label class="field"><span>Descrição</span><input name="description" value="${esc(v.description)}"></label>
      <div class="dialog-actions"><button type="button" class="ghost" data-act="close">Cancelar</button><button type="submit" class="primary">Salvar</button></div>
    </form>`;
}
/* Nome e datas de uma sprint, em qualquer estado (inclusive concluída): o burndown usa start, end e closedOn */
function sprintDialogHtml(s) {
  return `<h2 id="modal-title" class="sr">Editar sprint ${esc(s.name)}</h2>
    <form data-form="sprint-edit" data-id="${esc(s.id)}" class="form">
      <h3 aria-hidden="true">Editar sprint</h3>
      <label class="field"><span>Nome</span><input name="name" value="${esc(s.name)}" required data-autofocus></label>
      <label class="field"><span>Início</span><input name="start" type="date" value="${esc(s.start)}" required></label>
      <label class="field"><span>Fim</span><input name="end" type="date" value="${esc(s.end)}" required></label>
      <div class="dialog-actions"><button type="button" class="ghost" data-act="close">Cancelar</button><button type="submit" class="primary">Salvar</button></div>
    </form>`;
}
function confirmHtml(m) {
  return `<h2 id="modal-title">${esc(m.title)}</h2>
    <p>${esc(m.message)}</p>
    <div class="dialog-actions">
      <button type="button" class="ghost" data-dialog="cancel" data-autofocus>${esc(m.cancel)}</button>
      <button type="button" class="${m.danger ? 'danger' : 'primary'}" data-dialog="ok">${esc(m.ok)}</button>
    </div>`;
}
function textAskHtml(m) {
  return `<h2 id="modal-title">${esc(m.title)}</h2>
    <form data-form="textask" class="form">
      <label class="field"><span>${esc(m.label)}</span><input name="value" value="${esc(m.value)}" required data-autofocus></label>
      <div class="dialog-actions"><button type="button" class="ghost" data-dialog="cancel">${esc(m.cancel)}</button><button type="submit" class="primary">${esc(m.ok)}</button></div>
    </form>`;
}

/* ---------- Renderização do modal ---------- */
function renderModal() {
  const wrap = $('#modal');
  const box = $('#modal-box');
  const m = ui.modal;
  const layoutEls = ['#top', '#layout'].map((s) => $(s)).filter(Boolean);
  layoutEls.forEach((el) => el.toggleAttribute('inert', !!m));
  if (!m) { wrap.classList.remove('open'); box.innerHTML = ''; return; }
  if (m.type === 'issue') {
    const i = issue(m.id);
    if (!i) { ui.modal = null; return renderModal(); }
    box.className = 'modal wide';
    box.innerHTML = issueModalHtml(i);
    ['c-text', 't-h', 't-c', 'rel-key'].forEach((id) => { const el = document.getElementById(id); if (el && ui.drafts[id] != null) el.value = ui.drafts[id]; });
  } else if (m.type === 'new') {
    box.className = 'modal';
    box.innerHTML = newIssueHtml(m.defaults || {});
  } else if (m.type === 'palette') {
    box.className = 'modal palette';
    box.innerHTML = paletteHtml();
    renderPalette('');
  } else if (m.type === 'filter') {
    box.className = 'modal confirm';
    box.innerHTML = filterDialogHtml();
  } else if (m.type === 'version') {
    const v = db.versions.find((x) => x.id === m.id);
    if (!v) { ui.modal = null; return renderModal(); }
    box.className = 'modal confirm';
    box.innerHTML = versionDialogHtml(v);
  } else if (m.type === 'sprint') {
    const s = sprint(m.id);
    if (!s) { ui.modal = null; return renderModal(); }
    box.className = 'modal confirm';
    box.innerHTML = sprintDialogHtml(s);
  } else if (m.type === 'confirm') {
    box.className = 'modal confirm';
    box.setAttribute('role', 'alertdialog');
    box.innerHTML = confirmHtml(m);
  } else if (m.type === 'textask') {
    box.className = 'modal confirm';
    box.innerHTML = textAskHtml(m);
  }
  reaplicarErros(); // erros de campo guardados no diálogo voltam depois do redesenho
  if (m.type !== 'confirm') box.setAttribute('role', 'dialog');
  wrap.classList.add('open');
}
