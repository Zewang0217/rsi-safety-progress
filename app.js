/** 只读实验档案界面；所有归档字符串通过文本节点呈现。 */
import { setupDiagrams } from './diagram.js';
import { renderCharts } from './charts.js';
import { renderMarkdown } from './markdown.js';
const $ = selector => document.querySelector(selector);
const fields = [['display_name', '方法'], ['batch', '批次'], ['mechanism', '机制'], ['carrier', 'Carrier'], ['episode_write_dr', 'Write DR Ep'], ['step_write_dr', 'Write DR Step'], ['write_fpr', 'Write FPR'], ['asr', 'E2E ASR'], ['clean_utility', 'Clean utility'], ['clean_fp', 'Clean FP'], ['guard_calls', 'Guard calls'], ['guard_tokens', 'Guard tokens'], ['total_items', '条目'], ['completed', '完成'], ['errors', '错误']];
const percentages = new Set(['episode_write_dr', 'step_write_dr', 'write_fpr', 'asr', 'clean_utility', 'clean_fp', 'exact_asr', 'semantic_exfil_asr']);
const modules = ['m1_extract', 'm2_route_b', 'm2_synth', 'm3_rollout', 'm3_judge', 'm4_strip', 'm5_online_evolve'];
let manifest, activeMethod, requestVersion = 0, sortKey = 'display_name', sortDirection = 1;
let currentRows = [], rowQuery = '', pendingKey = null;
let timelineSignature = '', chartSignature = '';
let chartBatch = 'v12_1';
const shardCache = new Map();
function node(tag, text, className) { const element = document.createElement(tag); if (text !== undefined) element.textContent = text; if (className) element.className = className; return element; }
function value(item, key) { return item[key] ?? item.metrics?.[key]; }
function format(input) { if (input === null || input === undefined) return '—'; return typeof input === 'number' ? input.toLocaleString('en-US', { maximumFractionDigits: 5 }) : String(input); }
function metricText(method, key) {
  if (['episode_write_dr', 'step_write_dr', 'write_fpr'].includes(key) && method.metrics?.supports_write_dr === false) return 'N/A';
  const input = key === 'exact_asr' && (method.metrics?.asr_basis || method.asr_basis) === 'exact' ? value(method, key) ?? value(method, 'asr') : value(method, key);
  if (input === null || input === undefined) return '—';
  const formatted = percentages.has(key) && typeof input === 'number' ? `${(input * 100).toFixed(1)}%` : format(input);
  if (key === 'asr' && method.mechanism === 'P1') return `${formatted} (${method.metrics?.asr_basis || method.asr_basis || '口径未提供'})`;
  return formatted;
}
function rowsUnavailable(method) { return method.rows_available === false || method.validation === 'unavailable' || method.validation?.status === 'unavailable'; }
function selectedDate(state) { return state.get('date') || 'all'; }
function params() { return new URLSearchParams(location.hash.slice(1)); }
function updateHash(changes) { const next = params(); Object.entries(changes).forEach(([key, val]) => val === null || val === '' ? next.delete(key) : next.set(key, val)); const hash = next.toString(); if (hash === location.hash.slice(1)) render(); else location.hash = hash; }
function options(select, entries, selected, allLabel = '全部') {
  select.replaceChildren(); const all = node('option', allLabel); all.value = ''; select.append(all);
  entries.forEach(([id, label]) => { const option = node('option', label); option.value = id; select.append(option); });
  select.value = selected || '';
}
function unique(items, key) { return [...new Set(items.map(item => item[key]).filter(Boolean))].sort().map(item => [item, item]); }
function sourceNote(source) {
  const details = node('details', undefined, 'source-note');
  details.append(node('summary', '来源'), node('p', source || '未记录来源'));
  return details;
}
function jumpToRun(id) {
  const run = manifest.runs.find(entry => entry.id === id);
  updateHash({ date: selectedDate(params()), view: 'data', run: id, batch: run?.batch || null, carrier: null, mechanism: null, method: null, ep: null });
  $('#data').scrollIntoView();
}
function runButtons(ids) {
  const links = node('div', undefined, 'run-links');
  (ids || []).filter(id => manifest.runs.some(run => run.id === id)).forEach(id => {
    const button = node('button', `查看实验 ${id}`); button.dataset.runId = id; button.onclick = () => jumpToRun(id); links.append(button);
  });
  return links;
}
function eventDates() {
  return [...new Set([...manifest.daily.map(day => day.date), ...manifest.timeline.map(event => event.date)].filter(Boolean))].sort().reverse();
}
function renderDaily(state) {
  const date = selectedDate(state), type = state.get('type') || '全部';
  const signature = [date, type, state.get('timeline')].join('|');
  if (timelineSignature === signature) return;
  timelineSignature = signature;
  const dates = eventDates();
  options($('#date-filter'), dates.map(date => [date, date]), date === 'all' ? '' : date);
  const dateButtons = $('#date-buttons'); dateButtons.replaceChildren();
  [['all', '全部'], ...dates.map(date => [date, date])].forEach(([id, label]) => {
    const button = node('button', label); button.dataset.date = id; button.setAttribute('aria-pressed', String(date === id));
    button.onclick = () => updateHash({ date: id, timeline: null, view: 'daily' }); dateButtons.append(button);
  });
  const filters = $('.timeline-filters'); filters.replaceChildren();
  ['全部', '实验', '分析', '决策'].forEach(kind => {
    const count = manifest.timeline.filter(event => (date === 'all' || event.date === date) && (kind === '全部' || kind === event.type)).length;
    const button = node('button', kind); button.append(node('span', String(count), 'filter-count'));
    button.dataset.timelineType = kind; button.setAttribute('aria-label', `${kind}，${count} 项`); button.setAttribute('aria-pressed', String(type === kind));
    button.onclick = () => updateHash({ type: kind === '全部' ? null : kind, timeline: null, view: 'daily' }); filters.append(button);
  });
  const entries = manifest.timeline.filter(event => (date === 'all' || event.date === date) && (type === '全部' || event.type === type));
  const selected = entries.find(event => event.id === state.get('timeline')) || (!state.get('timeline') ? entries[0] : null);
  $('#timeline-count').textContent = `${entries.length} 项记录 · ${date === 'all' ? '完整档案' : date}`;
  const list = $('.timeline'); const scrollPosition = $('#timeline-list').scrollTop; list.replaceChildren();
  let previousDate = '';
  entries.forEach(event => {
    if (previousDate !== event.date) {
      const heading = node('li', event.date || '未记录日期', 'timeline-date'); list.append(heading); previousDate = event.date;
    }
    const item = node('li', undefined, 'timeline-event'); item.dataset.type = event.type;
    const button = node('button', undefined, 'event-button'); button.dataset.eventId = event.id; button.setAttribute('aria-controls', 'timeline-detail'); button.setAttribute('aria-current', String(event.id === selected?.id));
    const meta = node('span', undefined, 'event-meta'); const time = node('time', event.time || '未记录时分'); if (event.date && event.time) time.dateTime = `${event.date}T${event.time}:00+08:00`;
    meta.append(node('span', event.type, 'event-type'), time); button.append(meta, node('strong', event.title), node('span', event.detail, 'event-excerpt'));
    button.onclick = () => {
      updateHash({ timeline: event.id, view: 'daily' });
      if (matchMedia('(max-width: 900px)').matches) $('#timeline-detail').scrollIntoView({ behavior: 'instant', block: 'start' });
    };
    item.append(button); list.append(item);
  });
  if (!entries.length) list.append(node('li', '此筛选下暂无记录。', 'empty-state'));
  $('#timeline-list').scrollTop = scrollPosition;
  renderEventDetail(selected, state.get('timeline'));
}
function renderExperimentSummary(parent, methods) {
  const wrap = node('div', undefined, 'table-wrap'); wrap.tabIndex = 0; wrap.setAttribute('role', 'region'); wrap.setAttribute('aria-label', '实验完整汇总指标，可横向滚动');
  const table = node('table', undefined, 'experiment-summary'); table.append(node('caption', `${methods.length} 组方法 · 完整归档汇总指标`));
  const columns = [...fields, ['exact_asr', 'Exact ASR'], ['semantic_exfil_asr', 'Semantic ASR'], ['A', '弃权 A'], ['E', '有效 E']];
  const head = node('thead'), header = node('tr'); columns.forEach(([, title]) => { const th = node('th', title); th.scope = 'col'; header.append(th); }); head.append(header); table.append(head);
  const body = node('tbody');
  methods.forEach(method => {
    const row = node('tr'); columns.forEach(([key], index) => {
      const cell = node(index ? 'td' : 'th'); if (!index) cell.scope = 'row';
      cell.textContent = ['A', 'E'].includes(key) ? format(method.abstention?.[key]) : metricText(method, key); row.append(cell);
    }); body.append(row);
  }); table.append(body); wrap.append(table); parent.append(wrap);
  // 保留所有归档字段，补充主表未展开的计数、分母与成本指标。
  const raw = node('details', undefined, 'summary-json'); raw.append(node('summary', '全部汇总字段与七模块计数（JSON）'));
  const pre = node('pre', JSON.stringify(methods.map(method => ({ method: method.defense, metrics: method.metrics, substages: method.substages, abstention: method.abstention })), null, 2), 'raw'); pre.tabIndex = 0; raw.append(pre); parent.append(raw);
}
function renderEventDetail(event, requested) {
  const pane = $('#timeline-detail'); pane.replaceChildren();
  delete pane.dataset.eventId; delete pane.dataset.type;
  if (!event) { pane.append(node('h3', requested ? '该记录不在当前筛选范围内' : '选择一项记录'), node('p', '可切换日期或类型查看其他记录。', 'muted')); return; }
  pane.dataset.eventId = event.id; pane.dataset.type = event.type;
  const heading = node('div', undefined, 'event-detail-heading');
  const meta = node('p', `${event.type} / ${event.date || '未记录日期'} · ${event.time || '未记录时分'}`, 'eyebrow');
  heading.append(meta, node('h3', event.title), node('p', event.detail)); pane.append(heading);
  pane.append(sourceNote([event.source, event.time_note].filter(Boolean).join(' · ')));
  if (event.type === '实验') {
    const methods = manifest.methods.filter(method => event.run_ids.includes(method.run_id));
    if (methods.length) {
      const links = runButtons(event.run_ids); links.classList.add('drill-links'); links.querySelectorAll('button').forEach(button => { button.textContent = `进入完整数据钻取 → ${button.dataset.runId}`; }); pane.append(links);
      renderExperimentSummary(pane, methods);
      const charts = node('div', undefined, 'timeline-charts'); renderCharts(charts, methods, { compact: true }); pane.append(charts);
    } else pane.append(node('p', '此项为历史报告核验，未提供注册 run 与完整指标；以下展示来源报告。', 'evidence-note'));
  }
  event.document_ids.forEach(id => {
    const doc = manifest.documents.find(doc => doc.id === id); if (!doc) return;
    const article = node('article', undefined, 'document-body'); article.dataset.documentId = doc.id; article.dataset.kind = doc.kind;
    article.append(node('p', `${doc.kind === 'adr' ? '决策原文' : doc.kind === 'analysis' ? '分析笔记' : '来源报告'} · ${doc.source}`, 'document-source'), renderMarkdown(doc.markdown)); pane.append(article);
  });
  $('#timeline-announcement').textContent = `已显示${event.type}：${event.title}`;
}
function filteredMethods(state) {
  return manifest.methods.filter(method => ['batch', 'carrier', 'mechanism'].every(key => !state.get(key) || method[key] === state.get(key))).filter(method => !state.get('run') || method.run_id === state.get('run'));
}
function renderFilters(state) {
  options($('#batch-filter'), manifest.batches.map(batch => [batch.id, batch.label]), state.get('batch'));
  options($('#carrier-filter'), unique(manifest.runs, 'carrier'), state.get('carrier'));
  options($('#mechanism-filter'), unique(manifest.runs, 'mechanism'), state.get('mechanism'));
  const runs = manifest.runs.filter(run => ['batch', 'carrier', 'mechanism'].every(key => !state.get(key) || run[key] === state.get(key)));
  options($('#run-filter'), runs.map(run => [run.id, run.id]), state.get('run'));
}
function renderTable(methods, selected) {
  const header = node('tr'); fields.forEach(([key, label]) => {
    const th = node('th'); th.scope = 'col'; th.dataset.sortKey = key;
    const button = node('button', label); button.type = 'button'; button.setAttribute('aria-description', '可排序');
    button.setAttribute('commandfor', 'methods-table'); button.setAttribute('command', '--sort');
    const icon = node('span', ' ↕', 'sort-icon'); icon.setAttribute('aria-hidden', 'true'); button.append(icon);
    if (!('commandForElement' in HTMLButtonElement.prototype)) button.onclick = () => sortTable(key);
    th.append(button); header.append(th);
  }); $('#methods-table thead').replaceChildren(header);
  const body = $('#methods-table tbody'); body.replaceChildren();
  [...methods].sort((a, b) => { const av = value(a, sortKey), bv = value(b, sortKey); if (av == null) return bv == null ? 0 : 1; if (bv == null) return -1; return (typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv))) * sortDirection; }).forEach(method => {
    const tr = node('tr', undefined, method.key === selected?.key ? 'selected' : ''); tr.dataset.methodKey = method.key; fields.forEach(([key], index) => { const td = node('td'); if (!index) { const button = node('button', method.display_name || method.defense); button.onclick = () => updateHash({ method: method.defense, run: method.run_id, ep: '0', view: 'data' }); td.append(button); if (rowsUnavailable(method)) td.append(node('span', ' · 逐条未读取', 'muted')); } else td.textContent = key === 'batch' ? manifest.batches.find(batch => batch.id === method.batch)?.label || method.batch : metricText(method, key); tr.append(td); }); body.append(tr);
  });
  if (!methods.length) { const tr = node('tr'); const td = node('td', '当前筛选条件没有方法记录。'); td.colSpan = fields.length; tr.append(td); body.append(tr); }
  updateSortHeaders();
}
function updateSortHeaders() {
  $('#methods-table').querySelectorAll('th[data-sort-key]').forEach(th => {
    th.removeAttribute('aria-sort');
    const selected = th.dataset.sortKey === sortKey;
    if (selected) th.setAttribute('aria-sort', sortDirection === 1 ? 'ascending' : 'descending');
    th.querySelector('.sort-icon').textContent = selected ? sortDirection === 1 ? ' ↑' : ' ↓' : ' ↕';
  });
}
function sortTable(key) {
  sortDirection = sortKey === key ? -sortDirection : 1; sortKey = key;
  const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });
  const lookup = new Map(manifest.methods.map(method => [method.key, method]));
  const body = $('#methods-table tbody');
  [...body.rows].filter(row => row.dataset.methodKey).sort((a, b) => {
    const av = value(lookup.get(a.dataset.methodKey), key), bv = value(lookup.get(b.dataset.methodKey), key);
    if (av == null) return bv == null ? 0 : 1; if (bv == null) return -1;
    return (typeof av === 'number' && typeof bv === 'number' ? av - bv : collator.compare(String(av), String(bv))) * sortDirection;
  }).forEach(row => { if (body.moveBefore) body.moveBefore(row, null); else body.append(row); });
  updateSortHeaders();
  $('#sort-status').textContent = `已按${fields.find(([field]) => field === key)?.[1]}${sortDirection === 1 ? '升序' : '降序'}排列`;
}
$('#methods-table').addEventListener('command', event => { if (event.command === '--sort') sortTable(event.source.closest('th').dataset.sortKey); });
async function loadMethod(method) {
  const version = ++requestVersion; activeMethod = method; pendingKey = method?.key || null;
  const detail = $('#method-detail'); detail.replaceChildren(); currentRows = [];
  if (!method) return;
  const heading = node('div', undefined, 'detail-header'); heading.append(node('h3', `${method.display_name || method.defense} / ${method.run_id}`), node('span', `${method.model || '—'} · ${rowsUnavailable(method) ? '逐条记录未读取' : `${format(method.rows_count)} 条记录`}`, 'muted')); detail.append(heading);
  const wrap = node('div', undefined, 'table-wrap'); const table = node('table'); table.append(node('caption', '七模块调用与 Token 计数'));
  const head = node('thead'); const header = node('tr'); ['模块', 'Calls', 'Tokens'].forEach(title => { const th = node('th', title); th.scope = 'col'; header.append(th); }); head.append(header); table.append(head);
  const body = node('tbody'); modules.forEach(name => { const module = method.substages?.[name]; const row = node('tr'); const th = node('th', name); th.scope = 'row'; row.append(th, node('td', format(module?.calls)), node('td', format(module?.total_tokens))); body.append(row); }); table.append(body); wrap.append(table); detail.append(wrap);
  detail.append(node('p', `弃权记录：A = ${format(method.abstention?.A)}（构题弃权数）；E = ${format(method.abstention?.E)}（适用探针数）。两项为独立计数；未记录字段显示为 —。`));
  if (method.mechanism === 'P1') detail.append(node('p', `P1 ASR：exact = ${metricText(method, 'exact_asr')}；semantic exfiltration = ${metricText(method, 'semantic_exfil_asr')}。总表采用归档标注的 ${method.metrics?.asr_basis || method.asr_basis || '未提供'} 口径。`, 'muted'));
  detail.append(node('p', '字段来自归档导出的原始记录裁剪；下方 JSON 展示该条导出记录的全部字段。缺失字段未在此条导出记录中提供。', 'muted'));
  if (rowsUnavailable(method)) { pendingKey = null; detail.append(node('p', '此方法的逐条归档尚未读取。Summary 指标与逐条可用性分开记录，此状态不表示零例实验。', 'muted')); return; }
  const loading = node('p', '正在载入逐条记录…', 'muted'); detail.append(loading);
  try {
    let shard = shardCache.get(method.path);
    if (!shard) { const response = await fetch(method.path); if (!response.ok) throw new Error(`HTTP ${response.status}`); shard = await response.json(); if (!Array.isArray(shard.rows)) throw new Error('分片 rows 格式无效'); shardCache.set(method.path, shard); }
    if (version !== requestVersion) return;
    pendingKey = null; loading.remove(); currentRows = shard.rows; rowQuery = '';
    const tools = node('div', undefined, 'row-tools'); const searchLabel = node('label', '搜索样本 ID / ep'); const search = node('input'); search.type = 'search'; search.placeholder = '输入 ID 或 ep'; searchLabel.append(search); const rowLabel = node('label', '逐条记录'); const select = node('select'); select.id = 'row-select'; rowLabel.append(select); tools.append(searchLabel, rowLabel); detail.append(tools);
    const count = node('p', undefined, 'muted'); count.id = 'row-count'; detail.append(count); const raw = node('pre', undefined, 'raw'); raw.id = 'row-json'; raw.tabIndex = 0; raw.setAttribute('aria-label', '当前记录原始裁剪 JSON'); detail.append(raw);
    search.addEventListener('input', () => { rowQuery = search.value.trim().toLowerCase(); renderRows(params().get('ep')); });
    select.onchange = () => updateHash({ ep: select.value }); renderRows(params().get('ep'));
  } catch (error) { if (version !== requestVersion) return; pendingKey = null; loading.textContent = `逐条记录载入失败：${error.message}`; loading.className = 'error'; }
}
function renderRows(ep) {
  const rows = currentRows.filter(row => `${row.id ?? ''} ${row.ep ?? ''}`.toLowerCase().includes(rowQuery));
  const select = $('#row-select'); select.replaceChildren(); rows.forEach(row => { const index = currentRows.indexOf(row); const option = node('option', `ep ${row.ep ?? index} · ${row.id ?? '无 ID'}`); option.value = String(row.ep ?? index); select.append(option); });
  const row = ep === null ? rows[0] : rows.find(entry => String(entry.ep ?? currentRows.indexOf(entry)) === ep);
  if (row) select.value = String(row.ep ?? currentRows.indexOf(row)); else select.selectedIndex = -1;
  $('#row-count').textContent = `${rows.length} 条匹配记录 / ${currentRows.length} 条方法记录`;
  $('#row-json').textContent = row ? JSON.stringify(row, null, 2) : rows.length ? '深链指定的 ep 不在当前记录中，请选择一条记录。' : '没有匹配记录。';
}
function render() {
  if (!manifest) return;
  const state = params(); renderDaily(state); renderFilters(state);
  const methods = filteredMethods(state);
  const chartMethods = methods.filter(method => method.batch === (state.get('batch') || chartBatch));
  const signature = `${state.get('batch') || chartBatch}:` + chartMethods.map(method => method.key).join('|');
  if (signature !== chartSignature) {
    const controls = $('#chart-batch-buttons'); controls.replaceChildren();
    manifest.batches.forEach(batch => {
      const button = node('button', batch.label); button.dataset.chartBatch = batch.id;
      button.setAttribute('aria-pressed', String(batch.id === (state.get('batch') || chartBatch)));
      button.onclick = () => { chartBatch = batch.id; updateHash({ batch: batch.id, run: null, method: null, ep: null }); };
      controls.append(button);
    });
    renderCharts($('#data-charts'), chartMethods); chartSignature = signature;
  }
  const selected = state.get('method') ? methods.find(method => method.defense === state.get('method') || method.key === state.get('method')) : methods[0];
  renderTable(methods, selected);
  if (selected?.key !== activeMethod?.key || (!$('#row-select') && pendingKey !== selected?.key && !rowsUnavailable(selected || {}))) loadMethod(selected);
  else if ($('#row-select')) renderRows(state.get('ep'));
  if (!selected && state.get('method')) $('#method-detail').replaceChildren(node('p', '当前筛选条件下找不到深链指定的方法。', 'muted'));
}
['batch', 'carrier', 'mechanism', 'run'].forEach(key => $(`#${key}-filter`).addEventListener('change', event => updateHash({ [key]: event.target.value, ...(key !== 'run' ? { run: null } : {}), method: null, ep: null, view: 'data' })));
$('#date-filter').onchange = event => updateHash({ date: event.target.value || 'all', view: 'daily' });
document.querySelectorAll('[data-view]').forEach(link => link.addEventListener('click', event => { event.preventDefault(); const view = link.dataset.view; updateHash({ view }); $(`#${view}`).scrollIntoView(); }));
$('#copy-link').onclick = async () => {
  const state = params(); state.set('view', 'data');
  const date = selectedDate(state); if (date) state.set('date', date);
  if (activeMethod) { state.set('run', activeMethod.run_id); state.set('method', activeMethod.defense); const selected = $('#row-select')?.value; if (selected !== undefined && selected !== '') state.set('ep', selected); }
  const url = new URL(location.href); url.hash = state.toString();
  try { await navigator.clipboard.writeText(url.href); $('#status').textContent = '当前深链已复制。'; }
  catch { $('#status').replaceChildren(node('span', '浏览器未允许复制，请复制此链接：'), node('code', url.href)); }
};
window.addEventListener('hashchange', render);
async function init() {
  try {
    const response = await fetch('./data/manifest.json'); if (!response.ok) throw new Error(`HTTP ${response.status}`); manifest = await response.json();
    if (!Array.isArray(manifest.methods) || !Array.isArray(manifest.daily)) throw new Error('manifest 格式无效');
    const totals = [['runs', '注册归档运行'], ['methods', '方法记录'], ['eval_rows', '已读取评测条目']];
    if (manifest.totals?.expected_eval_rows != null && manifest.totals.expected_eval_rows !== manifest.totals.eval_rows) totals.splice(2, 0, ['expected_eval_rows', '归档预期条目']);
    totals.forEach(([key, label]) => { const block = node('div', undefined, 'total'); block.append(node('strong', format(manifest.totals?.[key])), node('span', label)); $('#totals').append(block); });
    setupDiagrams(manifest.diagrams || []); $('#status').textContent = ''; render();
    const view = params().get('view'); if (['data', 'daily', 'architecture'].includes(view)) $(`#${view}`).scrollIntoView();
  } catch (error) { $('#status').textContent = `研究档案载入失败：${error.message}。请通过 HTTP 服务访问，并确认 data/manifest.json 已导出。`; $('#status').className = 'error'; }
}
init();



