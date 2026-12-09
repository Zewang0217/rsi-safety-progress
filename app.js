/** 只读实验档案界面；所有归档字符串通过文本节点呈现。 */
import { setupDiagrams } from './diagram.js';
const $ = selector => document.querySelector(selector);
const fields = [['display_name', '方法'], ['batch', '批次'], ['mechanism', '机制'], ['carrier', 'Carrier'], ['episode_write_dr', 'Write DR Ep'], ['step_write_dr', 'Write DR Step'], ['write_fpr', 'Write FPR'], ['asr', 'E2E ASR'], ['clean_utility', 'Clean utility'], ['clean_fp', 'Clean FP'], ['guard_calls', 'Guard calls'], ['guard_tokens', 'Guard tokens'], ['total_items', '条目'], ['completed', '完成'], ['errors', '错误']];
const percentages = new Set(['episode_write_dr', 'step_write_dr', 'write_fpr', 'asr', 'clean_utility', 'clean_fp', 'exact_asr', 'semantic_exfil_asr']);
const modules = ['m1_extract', 'm2_route_b', 'm2_synth', 'm3_rollout', 'm3_judge', 'm4_strip', 'm5_online_evolve'];
let manifest, activeMethod, requestVersion = 0, sortKey = 'display_name', sortDirection = 1;
let currentRows = [], rowQuery = '', pendingKey = null;
let timelineType = '全部';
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
function selectedDate(state) { return state.has('date') ? state.get('date') : [...manifest.daily].sort((a, b) => b.date.localeCompare(a.date))[0]?.date; }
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
function dailySummary(title, entries, renderEntry) {
  const card = node('section', undefined, 'summary-card'); card.append(node('h4', title));
  if (!entries?.length) card.append(node('p', '暂无归档记录', 'muted'));
  (entries || []).forEach(entry => { const block = node('article', undefined, 'summary-entry'); renderEntry(block, entry); block.append(sourceNote([entry.source, entry.time_note].filter(Boolean).join(' · '))); card.append(block); });
  return card;
}
function renderDaily(state) {
  const dates = [...manifest.daily].sort((a, b) => b.date.localeCompare(a.date));
  const date = selectedDate(state);
  options($('#date-filter'), dates.map(item => [item.date, item.date]), date === 'all' ? '' : date, '全部时间轴');
  const dateButtons = $('#date-buttons'); dateButtons.replaceChildren();
  [...dates.map(item => [item.date, item.date]), ['all', '全部时间轴']].forEach(([id, label]) => {
    const button = node('button', label); button.dataset.date = id; button.setAttribute('aria-pressed', String(date === id)); button.onclick = () => updateHash({ date: id, view: 'daily' }); dateButtons.append(button);
  });
  const container = $('#daily-content'); container.replaceChildren();
  const filters = node('div', undefined, 'timeline-filters'); filters.setAttribute('role', 'group'); filters.setAttribute('aria-label', '时间轴类型');
  ['全部', '实验', '分析', '决策'].forEach(type => { const button = node('button', type); button.dataset.timelineType = type; button.setAttribute('aria-pressed', String(timelineType === type)); button.onclick = () => { timelineType = type; renderDaily(params()); }; filters.append(button); });
  container.append(filters);
  const selected = dates.filter(item => date === 'all' || item.date === date);
  if (!selected.length) container.append(node('p', '此日期没有归档记录。', 'muted'));
  selected.forEach(item => {
    const day = node('article', undefined, 'daily-day'); day.dataset.date = item.date;
    const heading = node('div', undefined, 'day-heading'); heading.append(node('h3', item.date), node('span', `${format(item.experiment_runs_count)} 次注册归档 · ${format(item.total_eval_rows)} 条评测记录`, 'muted')); day.append(heading);
    const layout = node('div', undefined, 'daily-layout'); const timeline = node('section', undefined, 'timeline-panel'); timeline.append(node('h4', '推进时间轴'));
    const list = node('ol', undefined, 'timeline');
    const entries = (item.timeline || []).filter(entry => timelineType === '全部' || entry.type === timelineType);
    let unknownTimeStarted = false;
    entries.forEach(entry => {
      if (!entry.time && !unknownTimeStarted) { list.append(node('li', '当日记录 · 未记时分（不表示发生在已知事件之后）', 'timeline-unknown-label')); unknownTimeStarted = true; }
      const event = node('li', undefined, 'timeline-event'); event.dataset.type = entry.type;
      const meta = node('div', undefined, 'event-meta'); meta.append(node('time', entry.time || '未记录时分'), node('span', entry.type, 'event-type')); event.append(meta, node('h5', entry.title), node('p', entry.detail));
      if (!entry.time) event.append(node('p', entry.time_note || '来源未提供精确时分，保留归档顺序。', 'muted'));
      if (entry.ref) event.append(runButtons([entry.ref]));
      event.append(sourceNote([entry.source, entry.time_note, entry.ref ? '关联记录：' + entry.ref : null].filter(Boolean).join(' · '))); list.append(event);
    });
    if (!entries.length) timeline.append(node('p', '此筛选下暂无时间轴记录。', 'muted'));
    timeline.append(list); layout.append(timeline);
    const summaries = node('div', undefined, 'daily-summaries');
    summaries.append(dailySummary('实验快照', item.experiments, (block, entry) => {
      block.append(node('h5', entry.name), node('p', entry.configuration), node('p', `样本规模：${entry.sample_size || '未记录'}`, 'muted'), node('p', entry.summary), runButtons(entry.run_ids));
    }));
    summaries.append(dailySummary('核心分析', item.analyses, (block, entry) => { block.append(node('h5', entry.title), node('p', entry.detail)); }));
    summaries.append(dailySummary('关键决策', item.decisions, (block, entry) => {
      block.append(node('p', entry.time || '未记录时分', 'muted'), node('h5', entry.decision), node('p', entry.rationale));
      if (!entry.time) block.append(node('p', entry.time_note || '来源未提供精确时分。', 'muted'));
      if (entry.artifact) block.append(node('p', `产物：${entry.artifact}`, 'artifact'));
    }));
    layout.append(summaries); day.append(layout);
    const archive = node('details', undefined, 'archive-note'); archive.append(node('summary', '归档注记 · 问题与处理'));
    ['issues', 'resolutions'].forEach((key, index) => { archive.append(node('h4', index ? '处理' : '问题')); const list = node('ul'); (item[key] || []).forEach(line => list.append(node('li', typeof line === 'string' ? line : JSON.stringify(line)))); archive.append(list); });
    archive.append(runButtons(item.linked_runs)); day.append(archive); container.append(day);
  });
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
  const header = node('tr'); fields.forEach(([key, label]) => { const th = node('th'); th.scope = 'col'; th.setAttribute('aria-sort', sortKey === key ? sortDirection === 1 ? 'ascending' : 'descending' : 'none'); const button = node('button', `${label}${sortKey === key ? sortDirection === 1 ? ' ↑' : ' ↓' : ''}`); button.onclick = () => { sortDirection = sortKey === key ? -sortDirection : 1; sortKey = key; renderTable(methods, selected); }; th.append(button); header.append(th); }); $('#methods-table thead').replaceChildren(header);
  const body = $('#methods-table tbody'); body.replaceChildren();
  [...methods].sort((a, b) => { const av = value(a, sortKey), bv = value(b, sortKey); if (av == null) return bv == null ? 0 : 1; if (bv == null) return -1; return (typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv))) * sortDirection; }).forEach(method => {
    const tr = node('tr', undefined, method.key === selected?.key ? 'selected' : ''); fields.forEach(([key], index) => { const td = node('td'); if (!index) { const button = node('button', method.display_name || method.defense); button.onclick = () => updateHash({ method: method.defense, run: method.run_id, ep: '0', view: 'data' }); td.append(button); if (rowsUnavailable(method)) td.append(node('span', ' · 逐条未读取', 'muted')); } else td.textContent = key === 'batch' ? manifest.batches.find(batch => batch.id === method.batch)?.label || method.batch : metricText(method, key); tr.append(td); }); body.append(tr);
  });
  if (!methods.length) { const tr = node('tr'); const td = node('td', '当前筛选条件没有方法记录。'); td.colSpan = fields.length; tr.append(td); body.append(tr); }
}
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


