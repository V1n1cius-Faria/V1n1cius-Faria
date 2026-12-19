'use strict';
/* Atlas · 25 visões (parte 2): Roadmap, Wiki, Calendário, Relatórios e Administração. */

/* ---------- Roadmap ---------- */
function viewRoadmap() {
  const vs = db.versions.filter((v) => inScope(v.projectId))
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const cardFor = (title, sub, items, actHtml = '') => {
    const live = items.filter((i) => i.status !== 'Cancelado' && !childrenOf(i.id).length);
    const pct = live.length ? Math.round(live.reduce((a, i) => a + progressOf(i), 0) / live.length) : 0;
    return `<section class="card" aria-label="${esc(title)}">
      <div class="row"><h2 class="card-title" style="margin:0">${esc(title)}</h2><div class="grow"></div>${actHtml}</div>
      <div class="small muted" style="margin:4px 0">${sub}</div>
      <div class="bar" role="img" aria-label="${pct}% concluído"><span style="width:${pct}%"></span></div>
      <div class="small muted">${pct}% concluído · ${plural(items.length, 'tarefa', 'tarefas')}</div>
      <div class="stack" style="margin-top:10px">${items.map(rowIssue).join('') || '<p class="muted small">Sem tarefas.</p>'}</div>
    </section>`;
  };
  const cards = vs.map((v) => {
    const items = db.issues.filter((i) => i.versionId === v.id);
    const late = v.due && v.due < today() && items.some(isOpen);
    const sub = `${esc(proj(v.projectId)?.key)} · ${v.description ? esc(v.description) + ' · ' : ''}<span class="${late ? 'late' : ''}">${v.due ? 'Entrega: ' + fmtDate(v.due) : 'Sem data'}</span>`;
    const acts = `<button type="button" class="ghost small" data-act="version-edit" data-id="${esc(v.id)}">Editar<span class="sr"> versão ${esc(v.name)}</span></button>
      <button type="button" class="ghost danger small" data-act="version-del" data-id="${esc(v.id)}">Excluir<span class="sr"> versão ${esc(v.name)}</span></button>`;
    return cardFor(v.name, sub, items, acts);
  }).join('');
  const semVersao = scoped().filter((i) => !i.versionId && isOpen(i));
  const extra = semVersao.length ? cardFor('Sem versão', 'Tarefas abertas sem versão de destino', semVersao) : '';
  return `<div class="page-title"><h1>Roadmap</h1></div>
    <form class="card form-inline" data-form="version" aria-label="Nova versão">
      ${projectField()}
      <label class="field"><span>Nome</span><input name="name" placeholder="ex.: v2.0" required></label>
      <label class="field"><span>Entrega</span><input name="due" type="date"></label>
      <label class="field" style="flex:1;min-width:200px"><span>Descrição</span><input name="description"></label>
      <button class="primary" type="submit">Criar versão</button>
    </form>
    <div class="grid2">${cards}${extra}</div>
    ${!vs.length && !extra ? emptyState('Nenhuma versão. Crie uma para planejar entregas.') : ''}`;
}

/* ---------- Wiki ---------- */
function viewWiki() {
  const pages = db.wiki.filter((p) => inScope(p.projectId));
  const cur = pages.find((p) => p.id === ui.wikiId) || pages[0];
  ui.wikiId = cur ? cur.id : null;
  const nav = pages.map((p) => `<button type="button" class="nav-item" data-act="wiki-select" data-id="${esc(p.id)}" ${cur && p.id === cur.id ? 'aria-current="page"' : ''}>
      <span>${esc(p.title)}</span> <span class="muted small">${esc(proj(p.projectId)?.key)}</span></button>`).join('') || '<p class="muted small">Sem páginas.</p>';
  const editor = cur ? `<div class="wiki-edit">
      <div class="row">
        <label class="field" style="flex:1;min-width:200px"><span>Título da página</span><input data-wtitle="${esc(cur.id)}" value="${esc(cur.title)}"></label>
        <label class="field"><span>Projeto</span><select data-wproj="${esc(cur.id)}">${projectOptions(cur.projectId)}</select></label>
        <button type="button" class="ghost danger small" data-act="wiki-del" data-id="${esc(cur.id)}">Excluir página</button>
      </div>
      <div class="split">
        <label class="field"><span>Conteúdo (Markdown)</span><textarea data-wbody="${esc(cur.id)}" placeholder="Escreva em Markdown">${esc(cur.body)}</textarea></label>
        <div><h2 class="sec" style="margin:0 0 8px">Pré-visualização</h2><div class="md" id="wiki-prev">${md(cur.body, 2)}</div></div>
      </div>
    </div>` : emptyState('Crie uma página para começar.');
  return `<div class="page-title"><h1>Wiki</h1><div class="grow"></div><button type="button" class="primary" data-act="wiki-new">+ Nova página</button></div>
    <div class="wiki-layout"><nav class="card wiki-nav" aria-label="Páginas da wiki">${nav}</nav><section aria-label="Página">${editor}</section></div>`;
}

/* ---------- Calendário (prazos e sprints do mês) ---------- */
function viewCalendar() {
  const base = /^\d{4}-\d{2}$/.test(ui.calMonth) ? ui.calMonth : today().slice(0, 7);
  const first = `${base}-01`;
  const startDow = new Date(first + 'T00:00:00Z').getUTCDay();
  const gridStart = addDays(first, -startDow);
  const byDay = new Map();
  scoped().filter((i) => i.due && isOpen(i)).forEach((i) => pushTo(byDay, i.due, { kind: 'issue', i })); // legenda: prazos das tarefas abertas
  db.sprints.filter((s) => inScope(s.projectId)).forEach((s) => {
    if (s.start) pushTo(byDay, s.start, { kind: 'sprint', s, label: `Início ${s.name}` }); // sprint sem data não aparece no calendário
    if (s.end) pushTo(byDay, s.end, { kind: 'sprint', s, label: `Fim ${s.name}` });
  });
  const t = today();
  const monthName = new Date(first + 'T12:00:00Z').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const heads = DIAS.map((d) => `<div class="cal-h" aria-hidden="true">${d}</div>`).join('');
  // No celular o cabeçalho some: cada bloco traz o dia da semana, e os dias de outro mês trazem também o mês
  const semPrazos = ![...byDay].some(([day, evs]) => day.slice(0, 7) === base && evs.length);
  const cells = Array.from({ length: 42 }, (_, k) => {
    const day = addDays(gridStart, k);
    const out = day.slice(0, 7) !== base;
    const evs = byDay.get(day) || [];
    const dt = new Date(day + 'T12:00:00Z');
    const rotulo = DIAS[dt.getUTCDay()] + (out ? ', ' + dt.toLocaleDateString('pt-BR', { month: 'short', timeZone: 'UTC' }) : '');
    const chips = evs.map((e) => (e.kind === 'issue'
      ? `<button type="button" class="cal-ev ${isOverdue(e.i) ? 'late' : ''}" data-act="open" data-id="${esc(e.i.id)}" title="${esc(e.i.key)} · ${esc(e.i.title)}">${esc(e.i.key)} ${esc(e.i.title)}${isOverdue(e.i) ? '<span class="sr"> (atrasada)</span>' : ''}</button>`
      : `<span class="cal-ev" title="${esc(e.s.name)}">${esc(e.label)}</span>`));
    // A grade mostra 4 por dia; as demais ficam em .cal-resto, oculta na grade e visível na lista do celular (até 600 px), para nenhuma tarefa sumir
    return `<div class="cal-d ${out ? 'out' : ''} ${day === t ? 'today' : ''}">
      <span class="cal-n">${Number(day.slice(8))}</span><span class="cal-dw" aria-hidden="true">${rotulo}</span>${chips.slice(0, 4).join('')}
      ${evs.length > 4 ? `<div class="cal-resto">${chips.slice(4).join('')}</div><span class="small muted cal-mais">+${evs.length - 4} mais</span>` : ''}
      <span class="sr">${fmtDate(day)}: ${plural(evs.length, 'item', 'itens')}</span>
    </div>`;
  }).join('');
  return `<div class="page-title"><h1>Calendário</h1><div class="grow"></div>
      <button type="button" class="ghost small" data-act="cal-nav" data-dir="-1">← Mês anterior</button>
      <button type="button" class="ghost small" data-act="cal-nav" data-dir="0">Hoje</button>
      <button type="button" class="ghost small" data-act="cal-nav" data-dir="1">Próximo mês →</button>
      <h2 class="sec" style="margin:0 0 0 8px;text-transform:none;font-size:16px;color:var(--text)">${esc(monthName)}</h2></div>
    <p class="muted small">Prazos das tarefas abertas (em vermelho, os atrasados) e datas de início e fim das sprints.</p>
    <div class="cal" role="group" aria-label="${esc(monthName)}">${heads}${semPrazos ? '<p class="cal-vazio">Nenhum prazo nem sprint neste mês.</p>' : ''}${cells}</div>`;
}

/* ---------- Relatórios ---------- */
function timeRows() {
  const from = ui.timeFrom; const to = ui.timeTo;
  return db.time.filter((t) => {
    const i = issue(t.issueId);
    return i && inScope(i.projectId) && (!from || t.date >= from) && (!to || t.date <= to);
  });
}
function groupKey(t) {
  const i = issue(t.issueId);
  switch (ui.timeGroup) {
    case 'projeto': return proj(i.projectId)?.name || '—';
    case 'tarefa': return `${i.key} · ${i.title}`;
    case 'dia': return fmtDate(t.date);
    default: return userName(t.userId);
  }
}
function viewReports() {
  const is = scoped();
  const sprints = db.sprints.filter((s) => inScope(s.projectId));
  const rs = sprints.find((s) => s.id === ui.repSprint) || sprints.find((s) => s.state === 'active') || sprints[0];
  const byStatus = STATUSES.map((s, k) => [s, is.filter((i) => i.status === s).length, `st${k}`]);
  const byPrio = PRIORITIES.map((p, k) => [p, is.filter((i) => i.priority === p).length, `p${k}`]);
  const closedSprints = sprints.filter((s) => s.state === 'closed');
  const velocity = closedSprints.map((s) => [s.name, db.issues.filter((i) => i.sprintId === s.id && i.status === 'Concluído').reduce((a, i) => a + (i.points ?? 0), 0)]);
  const people = db.users.map((u) => {
    const mine = is.filter((i) => i.assigneeId === u.id);
    const openMine = mine.filter(isOpen);
    const hrs = db.time.filter((t) => t.userId === u.id && is.some((i) => i.id === t.issueId)).reduce((a, t) => a + t.hours, 0);
    return { name: u.name + (u.active ? '' : ' (removida)'), open: openMine.length, pts: openMine.reduce((a, i) => a + (i.points ?? 0), 0), hrs };
  }).filter((u) => u.open || u.hrs);
  // abertas sem responsável (ou com um responsável que não existe) têm linha própria: a coluna Abertas soma todas
  const userIds = new Set(db.users.map((u) => u.id));
  const semDono = is.filter((i) => isOpen(i) && !userIds.has(i.assigneeId));
  if (semDono.length) people.push({ name: 'Sem responsável', open: semDono.length, pts: semDono.reduce((a, i) => a + (i.points ?? 0), 0), hrs: null });
  const peopleRows = people.map((u) => `<tr><td>${esc(u.name)}</td><td>${u.open}</td><td>${fmtN(u.pts)}</td><td>${u.hrs == null ? '—' : fmtH(u.hrs)}</td></tr>`).join('');

  const rows = timeRows();
  const groups = new Map();
  rows.forEach((t) => { const k = groupKey(t); const g = groups.get(k) || { h: 0, n: 0 }; g.h += t.hours; g.n += 1; groups.set(k, g); });
  const sorted = [...groups.entries()].sort((a, b) => b[1].h - a[1].h);
  const total = rows.reduce((a, t) => a + t.hours, 0);
  const groupName = { pessoa: 'Pessoa', projeto: 'Projeto', tarefa: 'Tarefa', dia: 'Dia' }[ui.timeGroup] || 'Pessoa';
  const timeTable = sorted.length ? `<table class="tbl small"><caption class="sr">Horas registradas por ${groupName.toLowerCase()}</caption>
      <thead><tr><th scope="col">${groupName}</th><th scope="col">Horas</th><th scope="col">Lançamentos</th></tr></thead>
      <tbody>${sorted.map(([k, g]) => `<tr><td class="wrap-cell">${esc(k)}</td><td>${fmtH(g.h)}</td><td>${g.n}</td></tr>`).join('')}</tbody>
      <tfoot><tr><th scope="row">Total</th><th scope="row">${fmtH(total)}</th><th scope="row">${rows.length}</th></tr></tfoot></table>`
    : '<p class="muted">Nenhum lançamento nesse período.</p>';

  return `<div class="page-title"><h1>Relatórios</h1></div>
    <div class="grid2">
      <section class="card" aria-labelledby="r-status"><h2 class="card-title" id="r-status">Tarefas por status</h2>${bars(byStatus)}</section>
      <section class="card" aria-labelledby="r-prio"><h2 class="card-title" id="r-prio">Tarefas por prioridade</h2>${bars(byPrio)}</section>
    </div>
    <section class="card" aria-labelledby="r-time" style="margin-top:14px">
      <div class="row" style="margin-bottom:10px"><h2 class="card-title" id="r-time" style="margin:0">Tempo registrado</h2><div class="grow"></div>
        <button type="button" class="ghost small" data-act="csv-time">Exportar CSV</button></div>
      <div class="form-inline" style="margin-bottom:12px">
        <label class="field"><span>De</span><input type="date" data-rep-time="from" value="${esc(ui.timeFrom)}"></label>
        <label class="field"><span>Até</span><input type="date" data-rep-time="to" value="${esc(ui.timeTo)}"></label>
        <label class="field"><span>Agrupar por</span><select data-rep-time="group">
          ${optHtml([['pessoa', 'Pessoa'], ['projeto', 'Projeto'], ['tarefa', 'Tarefa'], ['dia', 'Dia']], ui.timeGroup, null)}</select></label>
        <button type="button" class="ghost small" data-act="time-all">Todo o período</button>
      </div>
      ${timeTable}
    </section>
    <section class="card" aria-labelledby="r-vel" style="margin-top:14px"><h2 class="card-title" id="r-vel">Velocidade por sprint concluída</h2>
      ${velocity.length ? bars(velocity.map(([n, v]) => [n, v, 'st3'])) : '<p class="muted">Conclua uma sprint para ver a velocidade (pontos concluídos).</p>'}
    </section>
    <section class="card" aria-labelledby="r-people" style="margin-top:14px"><h2 class="card-title" id="r-people">Carga por pessoa</h2>
      ${peopleRows ? `<div class="table-wrap"><table class="tbl small pessoas"><caption class="sr">Carga por pessoa</caption><thead><tr><th scope="col">Pessoa</th><th scope="col">Abertas</th><th scope="col">Pontos abertos</th><th scope="col">Horas registradas</th></tr></thead><tbody>${peopleRows}</tbody></table></div>` : '<p class="muted">Sem dados.</p>'}
    </section>
    <section class="card" aria-labelledby="r-burn" style="margin-top:14px"><div class="row" style="margin-bottom:10px"><h2 class="card-title" id="r-burn" style="margin:0">Burndown</h2><div class="grow"></div>
      ${rs ? `<label class="sr" for="rep-sprint">Sprint do burndown</label><select id="rep-sprint" data-rep="sprint">${optHtml(sprints.map((s) => [s.id, s.name]), rs.id, null)}</select>` : ''}</div>
      ${rs ? burndownSvg(rs) : emptyState('Crie uma sprint para ver o burndown.')}
    </section>`;
}
function burndown(sp) {
  const levadas = new Set(sp.carried || []); // tarefas abertas que saíram ao concluir a sprint continuam no gráfico
  const items = db.issues.filter((i) => i.sprintId === sp.id || levadas.has(i.id));
  const unit = (i) => i.points ?? 1;
  const total = items.reduce((a, i) => a + unit(i), 0);
  const days = Math.max(1, diffDays(sp.start, sp.end) + 1);
  const t = today();
  // Dia de fechamento de cada tarefa, calculado uma vez: localDay é caro e não depende do dia do gráfico
  const fechoDe = items.map((i) => (CLOSED.includes(i.status) ? (i.closedAt ? localDay(i.closedAt) : '0000') : null));
  const fechos = fechoDe.filter((f) => f !== null).sort(); // em ordem: o restante só muda quando um desses dias chega
  const restanteEm = (day) => items.reduce((a, i, n) => {
    const fechada = fechoDe[n] !== null && fechoDe[n] <= day;
    return a + (fechada ? 0 : unit(i));
  }, 0);
  const pts = [];
  let proximo = 0; // índice, em `fechos`, do próximo fechamento ainda não contado
  let restante = null; // restante do último dia calculado; recalculado só quando alguma tarefa fecha
  for (let d = 0; d < days; d++) {
    const day = addDays(sp.start, d);
    if (day > t || (sp.closedOn && day > sp.closedOn)) { pts.push(null); continue; } // depois de concluída, a sprint não tem mais pontos
    let mudou = restante === null;
    while (proximo < fechos.length && fechos[proximo] <= day) { proximo++; mudou = true; }
    if (mudou) restante = restanteEm(day);
    pts.push(restante);
  }
  return { total, days, pts };
}
function burndownSvg(sp) {
  const falta = [!sp.start && 'início', !sp.end && 'fim'].filter(Boolean); // sem as duas datas não há eixo: o gráfico não é desenhado
  if (falta.length) return emptyState(`Esta sprint está sem data de ${falta.join(' e de ')}. Edite a sprint para ver o burndown.`);
  const b = burndown(sp);
  const W = 640; const H = 220; const pad = 30;
  const tot = b.total || 1;
  const n = Math.max(1, b.days - 1);
  const X = (d) => pad + (d / n) * (W - 2 * pad);
  const Y = (v) => H - pad - (v / tot) * (H - 2 * pad);
  const ideal = `${X(0)},${Y(b.total)} ${X(n)},${Y(0)}`;
  const actual = b.pts.map((v, d) => (v == null ? null : `${X(d)},${Y(v)}`)).filter(Boolean).join(' ');
  // um ponto sem vizinho não forma segmento na polilinha (sprint de um dia, ou que começou hoje): vira marcador
  const marcas = b.pts.map((v, d) => (v != null && b.pts[d - 1] == null && b.pts[d + 1] == null ? `<circle cx="${X(d)}" cy="${Y(v)}" r="4" class="actual-dot"/>` : '')).join('');
  const last = b.pts.filter((v) => v != null).pop();
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Burndown de ${esc(sp.name)}: ${plural(b.total, 'ponto no total', 'pontos no total')}, ${last == null ? 'ainda sem dados' : plural(last, 'restante', 'restantes')}">
      <line x1="${pad}" y1="${H - pad}" x2="${W - pad}" y2="${H - pad}" class="axis"/>
      <line x1="${pad}" y1="${pad}" x2="${pad}" y2="${H - pad}" class="axis"/>
      <polyline points="${ideal}" class="ideal"/>
      <polyline points="${actual}" class="actual"/>
      ${marcas}
      <text x="${pad + 6}" y="${Y(b.total) - 8}" class="lbl">${fmtN(b.total)}</text>
      <text x="${pad}" y="${H - 8}" class="lbl">${fmtDate(sp.start)}</text>
      <text x="${W - pad}" y="${H - 8}" text-anchor="end" class="lbl">${fmtDate(sp.end)}</text>
    </svg>
    <p class="muted small">Linha tracejada: ideal. Linha azul: restante real (pontos; tarefas sem pontos contam 1).</p>`;
}

/* ---------- Administração ---------- */
function recoveryKeys() {
  try { return Object.keys(localStorage).filter((k) => k.startsWith(KEY_BACKUP)).sort(); } catch (_) { return []; }
}
function viewAdmin() {
  const projRows = flatProjects().map((p) => {
    const n = db.issues.filter((i) => i.projectId === p.id).length;
    return `<tr><td><span class="key">${esc(p.key)}</span></td><td>${'&nbsp;&nbsp;&nbsp;'.repeat(depth(p))}${esc(p.name)}</td>
      <td>${p.parentId ? esc(proj(p.parentId)?.name || '') : '—'}</td><td>${n}</td>
      <td class="right"><button type="button" class="ghost small" data-act="proj-edit" data-id="${esc(p.id)}">Renomear<span class="sr"> ${esc(p.name)}</span></button>
      <button type="button" class="ghost small danger" data-act="proj-del" data-id="${esc(p.id)}">Excluir<span class="sr"> ${esc(p.name)}</span></button></td></tr>`;
  }).join('');
  const userRows = db.users.map((u) => `<li class="row-i">
      ${avatar(u.id)}
      <span class="grow">${esc(u.name)} ${u.id === db.meId ? '<span class="muted small">(você)</span>' : ''} ${u.active ? '' : '<span class="muted small">(removida)</span>'}</span>
      ${u.id === db.meId ? '' : (u.active
        ? `<button type="button" class="ghost small danger" data-act="user-del" data-id="${esc(u.id)}">Remover<span class="sr"> ${esc(u.name)}</span></button>`
        : `<button type="button" class="ghost small" data-act="user-restore" data-id="${esc(u.id)}">Reativar<span class="sr"> ${esc(u.name)}</span></button>`)}
    </li>`).join('');
  const recov = recoveryKeys();
  const pendingHtml = pendingRaw != null ? `<section class="card" aria-labelledby="a-pend" style="border-color:var(--warning)">
      <h2 class="card-title" id="a-pend">Dados salvos ilegíveis</h2>
      <p class="small">Os dados salvos neste navegador não puderam ser lidos, e não há espaço para guardar uma cópia. Nada foi gravado por cima deles. Libere espaço e recarregue a página, ou baixe o arquivo agora para conferir.</p>
      <div class="inline"><button type="button" class="ghost small" data-act="pending-download">Baixar dados ilegíveis</button></div>
    </section>` : '';
  const recovHtml = recov.length ? `<section class="card" aria-labelledby="a-rec" style="border-color:var(--warning)">
      <h2 class="card-title" id="a-rec">Cópias de dados ilegíveis</h2>
      <p class="small">Os dados salvos antes não puderam ser lidos, e o texto original ficou guardado neste navegador. Para conferir, baixe a cópia. Para trazê-la de volta, corrija o arquivo e use Importar JSON, mais abaixo. Descartar apaga a cópia.</p>
      <ul class="rows" style="list-style:none;padding:0;margin:0">${recov.map((k, n) => `<li class="row-i">
          <span class="grow">Cópia ${n + 1}</span>
          <button type="button" class="ghost small" data-act="backup-download" data-key="${esc(k)}" data-n="${n + 1}">Baixar cópia ${n + 1}</button>
          <button type="button" class="ghost small danger" data-act="backup-discard" data-key="${esc(k)}">Descartar cópia ${n + 1}</button>
        </li>`).join('')}</ul>
    </section>` : '';
  return `<div class="page-title"><h1>Administração</h1></div>
    ${pendingHtml}${recovHtml}
    <section class="card" aria-labelledby="a-proj"><h2 class="card-title" id="a-proj">Projetos</h2>
      <div class="table-wrap" style="margin-bottom:12px"><table class="tbl small">
        <caption class="sr">Projetos cadastrados</caption>
        <thead><tr><th scope="col">Chave</th><th scope="col">Nome</th><th scope="col">Projeto pai</th><th scope="col">Tarefas</th><th scope="col"><span class="sr">Ações</span></th></tr></thead>
        <tbody>${projRows}</tbody></table></div>
      <form class="form-inline" data-form="project" aria-label="Novo projeto">
        <label class="field" style="flex:1;min-width:160px"><span>Nome</span><input name="name" required></label>
        <label class="field" style="width:130px"><span>Chave</span><input name="key" maxlength="8" pattern="[A-Za-z][A-Za-z0-9]{1,7}" title="2 a 8 letras ou números, começando por letra" required></label>
        <label class="field"><span>Projeto pai</span><select name="parentId"><option value="">Nenhum (projeto principal)</option>${projectOptions(null)}</select></label>
        <label class="field" style="flex:1;min-width:160px"><span>Descrição</span><input name="description"></label>
        <button class="primary" type="submit">Criar projeto</button>
      </form>
    </section>
    <div style="margin-top:14px">${fieldsAdminHtml()}</div>
    <div class="grid2" style="margin-top:14px">
      <section class="card" aria-labelledby="a-people"><h2 class="card-title" id="a-people">Pessoas</h2>
        <ul class="rows" style="list-style:none;padding:0;margin:0">${userRows}</ul>
        <form class="form-inline" data-form="user" style="margin-top:12px" aria-label="Nova pessoa">
          <label class="field" style="flex:1 1 200px"><span>Nome</span><input name="name" required></label>
          <button class="primary" type="submit">Adicionar pessoa</button>
        </form>
      </section>
      <section class="card" aria-labelledby="a-data"><h2 class="card-title" id="a-data">Dados</h2>
        <p class="muted small">Tudo fica salvo neste navegador. Exporte um backup em JSON para guardar ou levar os dados para outro computador.</p>
        <div class="inline">
          <button type="button" class="ghost" data-act="export">Exportar JSON</button>
          <button type="button" class="ghost" data-act="import-pick">Importar JSON…</button>
          <input id="import-file" type="file" accept="application/json,.json" hidden>
        </div>
        <div class="inline" style="margin-top:14px">
          <button type="button" class="danger" data-act="reset">Apagar tudo e carregar exemplo</button>
        </div>
        <p class="muted small">Isso apaga projetos, pessoas, tarefas, sprints, versões, campos personalizados, filtros salvos e wiki atuais. Exporte um backup antes, se precisar.</p>
      </section>
    </div>
    <section class="card" aria-label="Atalhos de teclado" style="margin-top:14px">
      <label><input type="checkbox" data-pref="atalhos" ${atalhosUmaTecla ? 'checked' : ''}> <strong>Atalhos de uma tecla</strong> (<kbd>C</kbd> nova tarefa e <kbd>/</kbd> buscar)</label>
      <p class="muted small">Eles valem quando o foco não está em campo de texto. Desligue se atrapalharem. Os atalhos com Ctrl (ou ⌘), como Ctrl+K e Ctrl+Z, continuam funcionando.</p>
    </section>`;
}

/* Projeto do cadastro de campos: o escolhido no cadastro, o projeto em foco, ou o primeiro */
function adminProjId() {
  if (proj(ui.adminProj)) return ui.adminProj;
  if (proj(ui.project)) return ui.project;
  return db.projects[0] ? db.projects[0].id : '';
}
/* Cadastro de campos personalizados: cada campo vale só para as tarefas do projeto escolhido */
function fieldsAdminHtml() {
  const pid = adminProjId();
  if (!pid) return `<section class="card" aria-labelledby="a-fields"><h2 class="card-title" id="a-fields">Campos personalizados</h2><p class="muted">Crie um projeto antes de criar campos.</p></section>`;
  const list = fieldsOf(pid);
  const rows = list.map((f) => `<tr>
      <td>${esc(f.name)}${QUERY_KEYS.includes(cfKey(f)) ? ' <span class="small late">nome reservado pela busca: renomeie</span>' : ''}</td>
      <td>${esc(FIELD_TYPES[f.type])}</td>
      <td>${f.type === 'list' ? esc(f.options.join(', ')) : '—'}</td>
      <td class="right">
        <button type="button" class="ghost small" data-act="cf-edit" data-id="${esc(f.id)}">Renomear<span class="sr"> ${esc(f.name)}</span></button>
        ${f.type === 'list' ? `<button type="button" class="ghost small" data-act="cf-opts" data-id="${esc(f.id)}">Opções<span class="sr"> de ${esc(f.name)}</span></button>` : ''}
        <button type="button" class="ghost small danger" data-act="cf-del" data-id="${esc(f.id)}">Excluir<span class="sr"> ${esc(f.name)}</span></button>
      </td></tr>`).join('');
  return `<section class="card" aria-labelledby="a-fields">
      <div class="row" style="margin-bottom:6px"><h2 class="card-title" id="a-fields" style="margin:0">Campos personalizados</h2><div class="grow"></div>
        <label class="field" style="min-width:220px"><span>Projeto</span><select data-admin-proj>${projectOptions(pid)}</select></label></div>
      <p class="muted small">Informações extras de cada tarefa, como segmento ou custo. Cada campo vale só para as tarefas do projeto escolhido. Ele aparece na tarefa, na criação e no CSV, e pode ser usado na busca como <code>nome_do_campo:valor</code> (espaços viram _, e valor com espaço vai entre aspas). Ao criar ou renomear, não use como nome: tipo, status, prio, resp, label, sprint ou is (a busca já usa esses nomes), nem dois-pontos (:) nem aspas ("). Um backup importado com esses nomes aparece marcado na lista.</p>
      ${list.length ? `<div class="table-wrap" style="margin-bottom:12px"><table class="tbl small">
        <caption class="sr">Campos de ${esc(proj(pid).name)}</caption>
        <thead><tr><th scope="col">Nome</th><th scope="col">Tipo</th><th scope="col">Opções</th><th scope="col"><span class="sr">Ações</span></th></tr></thead>
        <tbody>${rows}</tbody></table></div>` : '<p class="muted small">Este projeto ainda não tem campos.</p>'}
      <form class="form-inline" data-form="field" aria-label="Novo campo">
        <label class="field" style="flex:1;min-width:160px"><span>Nome do campo</span><input name="name" maxlength="60" required></label>
        <label class="field"><span>Tipo</span><select name="type">${optHtml(Object.entries(FIELD_TYPES), 'text', null)}</select></label>
        <label class="field" style="flex:1;min-width:200px"><span>Opções (só para Lista, separadas por vírgula)</span><input name="options" placeholder="Interno, Clientes, Parceiros"></label>
        <button class="primary" type="submit">Criar campo</button>
      </form>
    </section>`;
}

const VIEW_FN = {
  painel: viewPainel, lista: viewLista, board: viewBoard, backlog: viewBacklog, gantt: viewGantt,
  roadmap: viewRoadmap, wiki: viewWiki, calendario: viewCalendar, relatorios: viewReports, admin: viewAdmin,
};
