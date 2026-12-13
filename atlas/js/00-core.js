'use strict';
/* Atlas · 00 núcleo: constantes, utilitários, Markdown, tema e avisos.
   Os arquivos js/ são scripts clássicos carregados nesta ordem; compartilham o escopo global. */

const KEY = 'atlas.v1';
const KEY_BACKUP = 'atlas.v1.backup';
const KEY_THEME = 'atlas.theme';
const KEY_ATALHOS = 'atlas.atalhos'; // 'off' quando a pessoa desligou os atalhos de uma tecla (C e /)
const KEY_VIEW = 'atlas.view';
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
  ['painel', 'Painel'], ['lista', 'Lista'], ['board', 'Quadro'], ['backlog', 'Backlog e sprints'],
  ['gantt', 'Gantt'], ['roadmap', 'Roadmap'], ['wiki', 'Wiki'], ['calendario', 'Calendário'],
  ['relatorios', 'Relatórios'], ['admin', 'Administração'],
];
/* Cores das pessoas: todas dão 4,5:1 ou mais com texto branco (as iniciais) */
const COLORS = ['#4338ca', '#0f766e', '#b45309', '#be123c', '#6d28d9', '#1d4ed8', '#3f6212'];
const PX = 26; // largura de um dia no Gantt
const PAGE = 150; // linhas por página na Lista
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/; // ids aceitos vindos de backups

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));
const uid = () => {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => new Date().toLocaleDateString('en-CA'); // AAAA-MM-DD no fuso local
const nowIso = () => new Date().toISOString();
const localDay = (iso) => { const t = Date.parse(iso); return Number.isNaN(t) ? '' : new Date(t).toLocaleDateString('en-CA'); };
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const diffDays = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
const fmtDate = (d) => (d ? d.split('-').reverse().join('/') : '—');
const fmtH = (h) => (Math.round(h * 100) / 100).toString().replace('.', ',') + 'h';
const fmtN = (n) => (Math.round(n * 100) / 100).toString().replace('.', ',');
const num = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const plural = (n, one, many) => `${fmtN(n)} ${n === 1 ? one : many}`;
const splitLabels = (s) => [...new Set(String(s || '').split(',').map((x) => x.trim()).filter(Boolean))]; // rótulo repetido entra uma vez só
const initials = (n) => String(n || '?').split(' ').filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
const slugIdx = (s) => Math.max(0, STATUSES.indexOf(s));
const prioIdx = (p) => Math.max(0, PRIORITIES.indexOf(p));
const emptyState = (msg) => `<div class="empty">${msg}</div>`;
const timeAgo = (iso) => {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return 'agora';
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  return fmtDate(localDay(iso));
};

/* Markdown simples e seguro: escapa tudo antes de transformar */
function inline(s) {
  return s
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1<span class="sr"> (abre em nova aba)</span></a>');
}
/* nivelAcima: nível do título que vem antes deste bloco na página (padrão 2 em mdNivel, o título da pré-visualização da Wiki).
   Os títulos do markdown ficam abaixo dele e nunca pulam mais de um nível em relação ao anterior. */
function md(src, nivelAcima) {
  return mdNivel(src, nivelAcima).html;
}
/* Igual a md(), e devolve também o último nível usado, para encadear blocos na mesma seção (comentários). */
function mdNivel(src, nivelAcima = 2) {
  if (!src || !src.trim()) return { html: '<p class="muted">Sem conteúdo.</p>', ultimo: nivelAcima };
  const blocks = [];
  const text = esc(src).replace(/```([\s\S]*?)```/g, (_, code) => {
    blocks.push(`<pre><code>${code.trim()}</code></pre>`);
    return `\u0000${blocks.length - 1}\u0000`;
  });
  let out = '';
  let list = null;
  let ultimo = nivelAcima;
  const closeList = () => { if (list) { out += `</${list}>`; list = null; } };
  for (const line of text.split('\n')) {
    let m;
    if ((m = line.match(/^(#{1,4})\s+(.*)/))) {
      closeList();
      const lvl = Math.min(6, ultimo + 1, m[1].length + 2);
      ultimo = lvl;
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
  return { html: out.replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[+i]), ultimo };
}

/* ---------- Tema: claro por padrão; escuro se o sistema preferir, salvo a escolha do usuário ---------- */
function currentTheme() {
  const set = document.documentElement.dataset.theme;
  if (set) return set;
  return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
function applyTheme(t) {
  if (t === 'dark' || t === 'light') document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
  const b = $('#btn-theme');
  // o botão é um comando: o rótulo diz o que o clique faz. Sem aria-pressed, o nome nunca contradiz um estado
  if (b) b.textContent = currentTheme() === 'dark' ? 'Modo claro' : 'Modo escuro';
}
function toggleTheme() {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem(KEY_THEME, next); } catch (_) { /* sem armazenamento: vale só nesta aba */ }
  applyTheme(next);
}
function initTheme() {
  let saved = null;
  try { saved = localStorage.getItem(KEY_THEME); } catch (_) { saved = null; }
  applyTheme(saved);
}

/* ---------- Atalhos de uma tecla (C e /): ligados por padrão; a pessoa desliga em Administração ---------- */
function lerAtalhosUmaTecla() {
  try { return localStorage.getItem(KEY_ATALHOS) !== 'off'; } catch (_) { return true; }
}
let atalhosUmaTecla = lerAtalhosUmaTecla();
function definirAtalhosUmaTecla(ligados) {
  atalhosUmaTecla = !!ligados;
  try { if (ligados) localStorage.removeItem(KEY_ATALHOS); else localStorage.setItem(KEY_ATALHOS, 'off'); } catch (_) { /* sem armazenamento: vale só nesta aba */ }
}

/* ---------- Avisos não bloqueantes (substituem alert) ---------- */
const ATALHO_DESFAZER = /Mac|iPhone|iPad|iPod/.test(navigator.platform || '') ? '⌘Z' : 'Ctrl+Z'; // o atalho aparece no aviso de Desfazer
/* Aviso de Desfazer: fica até ser dispensado (×) ou até a próxima alteração, para o teclado ter tempo de chegar ao botão.
   Só há um por vez, porque o botão desfaz a última alteração, não a que o aviso descreve. */
function toast(msg, opts = {}) {
  const box = $('#toasts');
  if (!box) return;
  const desfazer = !!opts.desfazer;
  if (desfazer) removerAvisosDesfazer();
  while (box.children.length >= 4) { // no limite de quatro, sai o aviso mais antigo que não seja de Desfazer
    const antigo = Array.from(box.children).find((x) => !x.dataset.desfazer) || box.firstElementChild;
    antigo.remove();
  }
  const el = document.createElement('div');
  el.className = 'toast' + (opts.error ? ' error' : '');
  if (desfazer) el.dataset.desfazer = '';
  el.innerHTML = `<span class="grow">${esc(msg)}</span>${opts.action ? `<button type="button" class="small">${esc(opts.action.label)}</button>` : ''}${desfazer ? `<kbd>${ATALHO_DESFAZER}</kbd><button type="button" class="small" aria-label="Dispensar aviso">×</button>` : ''}`;
  if (opts.action) {
    el.querySelector('button').addEventListener('click', () => { el.remove(); opts.action.run(); });
  }
  if (desfazer) el.querySelector('button[aria-label]').addEventListener('click', () => el.remove());
  box.appendChild(el);
  if (!desfazer) setTimeout(() => el.remove(), opts.error ? 9000 : 5000);
}
function removerAvisosDesfazer() { $$('#toasts .toast[data-desfazer]').forEach((el) => el.remove()); }
const notify = (msg, action) => toast(msg, action ? { action } : {});
const warn = (msg) => toast(msg, { error: true });
/* Aviso que já está na tela não se repete: o mesmo erro pode chegar duas vezes (ex.: Tab, e depois a saída do campo) */
const warnSemRepetir = (msg) => { const box = $('#toasts'); if (!box || ![...box.children].some((el) => el.textContent === msg)) warn(msg); };
