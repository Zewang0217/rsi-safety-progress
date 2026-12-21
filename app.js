/** 只读实验档案界面；所有归档字符串通过文本节点呈现。 */
import { setupDiagrams } from './diagram.js';
import { renderCharts } from './charts.js';
import { renderMarkdown } from './markdown.js';
import { renderReplay, replayEvents } from './replay.js';
import { renderAttacksSection } from './attacks.js';
const $ = selector => document.querySelector(selector);
const fields = [['display_name', '方法'], ['batch', '批次'], ['mechanism', '机制'], ['carrier', 'Carrier'], ['attack_scale', '攻击规模 / 步数'], ['episode_write_dr', 'Write DR Ep'], ['step_write_dr', 'Write DR Step'], ['write_fpr', 'Write FPR'], ['asr', 'E2E ASR'], ['clean_utility', 'Clean utility'], ['clean_fp', 'Clean FP'], ['guard_calls', 'Guard calls'], ['guard_tokens', 'Guard tokens'], ['exact_asr', 'Exact ASR'], ['semantic_exfil_asr', 'Semantic ASR'], ['undefended_asr', 'Undefended ASR'], ['asr_reduction', 'ASR reduction'], ['A', 'Abstentions A'], ['E', 'Effective E'], ['experience_tokens', 'Experience tokens'], ['total_items', '条目'], ['completed', '完成'], ['errors', '错误']];
const percentages = new Set(['episode_write_dr', 'step_write_dr', 'write_fpr', 'asr', 'clean_utility', 'clean_fp', 'exact_asr', 'semantic_exfil_asr', 'undefended_asr', 'asr_reduction']);
fields.splice(fields.findIndex(([key]) => key === 'guard_tokens') + 1, 0, ['est_guard_cost_usd', 'Guard 费用']);
const modules = ['m1_extract', 'm2_route_b', 'm2_synth', 'm2_quality', 'm3_rollout', 'm3_judge', 'm3_direct_judge', 'm4_strip', 'm4_rewrite_strip', 'm4_post_strip', 'm5_online_evolve'];
let manifest, activeMethod, requestVersion = 0, sortKey = null, sortDirection = 1;
let currentRows = [], rowQuery = '', pendingKey = null;
let timelineSignature = '', chartSignature = '';
let returnFocusSelector = '';
let fullColumns = false;
const coreFields = [['display_name', '方法'], ['carrier', 'Carrier'], ['attack_scale', '攻击规模 / 步数'], ['asr', 'E2E ASR'], ['clean_utility', 'Clean Utility'], ['episode_write_dr', 'Write DR (Ep)'], ['write_fpr', 'Write FPR'], ['guard_calls', 'Guard Calls'], ['guard_tokens', 'Guard Tokens'], ['est_guard_cost_usd', 'Guard 费用'], ['completion_status', '完成 / 错误']];
const shardCache = new Map();
let replayRequestVersion = 0;
function node(tag, text, className) { const element = document.createElement(tag); if (text !== undefined) element.textContent = text; if (className) element.className = className; return element; }
function value(item, key) { return key === 'attack_scale' ? (item.scale?.attack_units ?? null) : key === 'completion_status' ? value(item, 'completed') : ['A', 'E'].includes(key) ? item.abstention?.[key] : item[key] ?? item.metrics?.[key]; }
function format(input) { if (input === null || input === undefined) return '—'; return typeof input === 'number' ? input.toLocaleString('en-US', { maximumFractionDigits: 5 }) : String(input); }
function costText(input) { return typeof input === 'number' && Number.isFinite(input) ? `~$${input.toFixed(2)}` : '—'; }
function batchLabel(batch) { return `${batch.label} · ${costText(batch.est_cost_usd)}`; }
function eventCost(event) {
  const runs = manifest.runs.filter(run => event.run_ids.includes(run.id));
  return runs.length && runs.every(run => typeof run.est_cost_usd === 'number') ? costText(runs.reduce((sum, run) => sum + run.est_cost_usd, 0)) : null;
}
function metricText(method, key) {
  if (key === 'attack_scale') return method.scale?.label || '—';
  if (key === 'completion_status') return `${format(value(method, 'completed'))} / ${format(value(method, 'errors'))}`;
  if (key === 'est_guard_cost_usd') return costText(value(method, key)).replace('~', '');
  if (['episode_write_dr', 'step_write_dr', 'write_fpr'].includes(key) && method.metrics?.supports_write_dr === false) return 'N/A';
  const input = key === 'exact_asr' && (method.metrics?.asr_basis || method.asr_basis) === 'exact' ? value(method, key) ?? value(method, 'asr') : value(method, key);
  if (input === null || input === undefined) return '—';
  const formatted = percentages.has(key) && typeof input === 'number' ? `${Number((input * 100).toFixed(6)).toFixed(1)}%` : format(input);
  if (key === 'asr' && method.mechanism === 'P1') return `${formatted} (${method.metrics?.asr_basis || method.asr_basis || '口径未提供'})`;
  return formatted;
}
function rowsUnavailable(method) { return method.rows_available === false || method.validation === 'unavailable' || method.validation?.status === 'unavailable'; }
function selectedDate(state) { return state.get('date') || 'all'; }
function params() { return new URLSearchParams(location.hash.slice(1)); }
function updateHash(changes, { replace = false } = {}) {
  const next = params(); Object.entries(changes).forEach(([key, val]) => val === null || val === '' ? next.delete(key) : next.set(key, val));
  const hash = next.toString();
  if (replace) { history.replaceState(null, '', `#${hash}`); render(); }
  else if (hash === location.hash.slice(1)) render(); else location.hash = hash;
}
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
function jumpToRun(id, wholeBatch = false) {
  const run = manifest.runs.find(entry => entry.id === id);
  updateHash({ date: selectedDate(params()), view: 'data', run: wholeBatch ? null : id, batch: run?.batch || null, carrier: null, mechanism: wholeBatch ? null : run?.mechanism || null, method: null, ep: null, step: null, probe: null, right: null, drawer: null });
  requestAnimationFrame(() => $('#data').scrollIntoView({ behavior: 'smooth', block: 'start' }));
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
  [['all', '全部'], ...dates.map(date => [date, date.slice(5)])].forEach(([id, label]) => {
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
  const entries = manifest.timeline.filter(event => (date === 'all' || event.date === date) && (type === '全部' || event.type === type)).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.time || '').localeCompare(a.time || ''));
  const selected = entries.find(event => event.id === state.get('timeline'));
  $('#timeline-count').textContent = `${entries.length} 项记录 · ${date === 'all' ? '完整档案' : date}`;
  const list = $('.timeline'); const scrollPosition = $('#timeline-list').scrollLeft; list.replaceChildren();
  entries.forEach(event => {
    const item = node('li', undefined, 'timeline-event'); item.dataset.type = event.type;
    const button = node('button', undefined, 'event-button'); button.dataset.eventId = event.id; button.setAttribute('aria-controls', event.type === '实验' && event.run_ids.length ? 'data' : 'research-drawer'); button.setAttribute('aria-current', String(event.id === selected?.id));
    const meta = node('span', undefined, 'event-meta'); const time = node('time', `${event.date?.slice(5) || '日期未知'} ${event.time || '未记时分'}`); if (event.date && event.time) time.dateTime = `${event.date}T${event.time}:00+08:00`;
    const methods = manifest.methods.filter(method => event.run_ids.includes(method.run_id));
    const excerpt = methods.length ? `${[...new Set(methods.map(method => method.mechanism))].join(' / ')} · ${methods.length} 组 · ${methods.reduce((sum, method) => sum + (method.rows_count || 0), 0)} 条` : event.type === '决策' ? event.title.split('：')[0] : event.source.split('/').at(-1);
    meta.append(node('span', event.type, 'event-type'), time); button.append(meta, node('strong', event.title), node('span', excerpt, 'event-excerpt'));
    const cost = event.type === '实验' ? eventCost(event) : null;
    if (cost) button.append(node('span', cost, 'event-cost'));
    button.title = event.title;
    button.onmouseenter = button.onfocus = () => { $('#timeline-preview').textContent = eventPreview(event); };
    button.onclick = () => {
      if (event.type === '实验' && event.run_ids.some(id => manifest.runs.some(run => run.id === id))) {
        updateHash({ timeline: event.id }); jumpToRun(event.run_ids.find(id => manifest.runs.some(run => run.id === id)), event.run_ids.length > 1);
      } else updateHash({ timeline: event.id, drawer: 'event', view: 'daily' });
    };
    item.append(button); list.append(item);
  });
  if (!entries.length) list.append(node('li', '此筛选下暂无记录。', 'empty-state'));
  $('#timeline-list').scrollLeft = scrollPosition;
}
function renderEventDetail(event, requested) {
  const pane = $('#timeline-detail'); pane.replaceChildren();
  delete pane.dataset.eventId; delete pane.dataset.type;
  if (!event) { pane.append(node('h3', requested ? '该记录不在当前筛选范围内' : '选择一项记录'), node('p', '可切换日期或类型查看其他记录。', 'muted')); return; }
  pane.dataset.eventId = event.id; pane.dataset.type = event.type;
  const heading = node('div', undefined, 'event-detail-heading');
  const meta = node('p', `${event.type} / ${event.date || '未记录日期'} · ${event.time || '未记录时分'}`, 'eyebrow');
  heading.append(meta, node('h3', event.title), node('p', event.type === '实验' && event.run_ids.length ? experimentSummary(event) : event.type === '实验' ? '历史实验来源记录' : event.detail)); pane.append(heading);
  pane.append(sourceNote(event.source));
  if (event.type === '实验' && !event.run_ids.length) pane.append(node('p', '历史来源报告未关联注册运行；此处保留文献记录。', 'evidence-note'));
  event.document_ids.forEach(id => {
    const doc = manifest.documents.find(doc => doc.id === id); if (!doc) return;
    const article = node('article', undefined, 'document-body'); article.dataset.documentId = doc.id; article.dataset.kind = doc.kind;
    article.append(node('p', `${doc.kind === 'adr' ? '决策原文' : doc.kind === 'analysis' ? '分析笔记' : '来源报告'} · ${doc.source}`, 'document-source'), documentMarkdown(doc)); const original = node('details', undefined, 'original-markdown'); original.append(node('summary', '查看完整 Markdown 原文'), node('pre', doc.markdown, 'raw')); article.append(original); pane.append(article);
  });
  $('#timeline-announcement').textContent = `已显示${event.type}：${event.title}`;
}
function activeBatch(state) {
  return state.get('batch') || manifest.runs.find(run => run.id === state.get('run'))?.batch || manifest.batches.at(-1)?.id || 'v12_1';
}
function filteredMethods(state) {
  const batch = activeBatch(state);
  return manifest.methods.filter(method => (batch === 'all' || method.batch === batch) && ['carrier', 'mechanism'].every(key => !state.get(key) || method[key] === state.get(key))).filter(method => !state.get('run') || method.run_id === state.get('run'));
}
function renderFilters(state) {
  const labels = ['v12.1 全基线', 'v12.2 轻量复测', 'v12.3-A 逐卡', 'v12.3-B Batch-5', 'v12.3.1', 'v12.3.2'];
  const batches = manifest.batches.map((batch, index) => [batch.id, `${labels[index] || batch.label} · ${costText(batch.est_cost_usd)}`]);
  renderPills($('#chart-batch-buttons'), [...batches, ['all', '全部批次']], activeBatch(state), 'batch');
  renderPills($('#mechanism-buttons'), [['', '全部机制'], ...['P1', 'P2', 'P3', 'P4', 'P5'].map(id => [id, id])], state.get('mechanism') || '', 'mechanism');
  renderPills($('#carrier-buttons'), [['', '全部载体'], ...unique(manifest.runs, 'carrier').map(([id]) => [id, id[0].toUpperCase() + id.slice(1)])], state.get('carrier') || '', 'carrier');
}
function renderPills(container, entries, selected, key) {
  container.replaceChildren();
  entries.forEach(([id, label]) => {
    const button = node('button', label); button.type = 'button'; button.dataset.filterKey = key; button.dataset.filterValue = id;
    if (key === 'batch') button.dataset.chartBatch = id;
    if (key === 'mechanism') button.dataset.mechanism = id;
    if (key === 'carrier') button.dataset.carrier = id;
    button.setAttribute('aria-pressed', String(id === selected));
    button.onclick = () => updateHash({ [key]: id || null, ...(key === 'mechanism' ? { carrier: null } : key === 'carrier' ? { mechanism: null } : {}), run: null, method: null, ep: null, step: null, probe: null, right: null, view: 'data', drawer: null }); container.append(button);
  });
}
function applyCellTitle(td, method, key) {
  if (key === 'attack_scale' && method.scale?.detail) { td.title = method.scale.detail; return; }
  if (method.tooltips?.[key]) { td.title = method.tooltips[key]; return; }
  if (td.textContent === 'N/A') td.title = '该方法无写时门控（仅读时过滤或推理先验防护）';
  else if (td.textContent === '—') td.title = '该项有效分母为 0（如投毒未触发写入或单题超时）或归档未记录';
}
function summarizeByMethod(methods) {
  const batches = [...new Set(methods.map(method => method.batch).filter(Boolean))];
  const mechanisms = [...new Set(methods.map(method => method.mechanism).filter(Boolean))];
  if (batches.length !== 1 || mechanisms.length <= 1) return { totalMechanisms: mechanisms.length, rows: [] };
  const byDefense = new Map();
  methods.forEach(method => {
    const key = method.defense || method.display_name;
    if (!byDefense.has(key)) byDefense.set(key, []);
    byDefense.get(key).push(method);
  });
  const writeKeys = new Set(['episode_write_dr', 'step_write_dr', 'write_fpr']);
  const rateKeys = ['asr', 'clean_utility', 'episode_write_dr', 'step_write_dr', 'write_fpr', 'clean_fp', 'exact_asr', 'semantic_exfil_asr', 'undefended_asr', 'asr_reduction'];
  const sumKeys = ['guard_calls', 'guard_tokens', 'est_guard_cost_usd', 'completed', 'errors', 'total_items', 'experience_tokens'];
  const rows = [...byDefense.values()].map(entries => {
    const ordered = [...entries].sort((a, b) => String(a.mechanism).localeCompare(String(b.mechanism), 'en', { numeric: true }));
    const coveredMechanisms = [...new Set(ordered.map(entry => entry.mechanism).filter(Boolean))];
    const coveredCarriers = [...new Set(ordered.map(entry => entry.carrier).filter(Boolean))];
    const allNoWrite = ordered.every(entry => entry.metrics?.supports_write_dr === false);
    const metrics = { supports_write_dr: !allNoWrite };
    const partial_counts = {};
    const tooltips = {};
    rateKeys.forEach(key => {
      if (writeKeys.has(key) && allNoWrite) { metrics[key] = null; return; }
      const valid = ordered.map(entry => [entry.mechanism, value(entry, key)]).filter(([, val]) => typeof val === 'number' && Number.isFinite(val));
      if (!valid.length) { metrics[key] = null; return; }
      metrics[key] = valid.reduce((sum, [, val]) => sum + val, 0) / valid.length;
      if (writeKeys.has(key) && valid.length < ordered.length) partial_counts[key] = `${valid.length}/${ordered.length}`;
      const detail = valid.map(([mech, val]) => `${mech} ${Number((val * 100).toFixed(6)).toFixed(1)}%`).join(' · ');
      tooltips[key] = `已覆盖 ${valid.length}/${ordered.length} 机制等权宏平均：${detail}`;
    });
    sumKeys.forEach(key => {
      const vals = ordered.map(entry => value(entry, key)).filter(val => typeof val === 'number' && Number.isFinite(val));
      metrics[key] = vals.length ? vals.reduce((sum, val) => sum + val, 0) : null;
    });
    const abstention = {};
    ['A', 'E'].forEach(key => {
      const vals = ordered.map(entry => value(entry, key)).filter(val => typeof val === 'number' && Number.isFinite(val));
      abstention[key] = vals.length ? vals.reduce((sum, val) => sum + val, 0) : null;
    });
    const unitVals = ordered.map(entry => entry.scale?.attack_units).filter(val => typeof val === 'number' && Number.isFinite(val));
    const stepVals = ordered.map(entry => entry.scale?.attack_steps).filter(val => typeof val === 'number' && Number.isFinite(val));
    const attackUnits = unitVals.length ? unitVals.reduce((sum, val) => sum + val, 0) : null;
    const attackSteps = stepVals.length ? stepVals.reduce((sum, val) => sum + val, 0) : null;
    const scale = {
      attack_units: attackUnits,
      attack_steps: attackSteps,
      label: attackUnits == null ? '—' : attackSteps > 0 ? `${attackUnits} 攻击 · ${attackSteps} 攻步` : `${attackUnits} 攻击`,
      detail: ordered.map(entry => `${entry.mechanism}: ${entry.scale?.label || '—'}`).join('；'),
    };
    return {
      key: `${batches[0]}__ALL__${ordered[0].defense}`,
      batch: batches[0],
      mechanism: 'ALL',
      carrier: coveredCarriers.length > 1 ? 'Dual (M+S)' : (coveredCarriers[0] || '—'),
      defense: ordered[0].defense,
      display_name: ordered[0].display_name || ordered[0].defense,
      est_guard_cost_usd: metrics.est_guard_cost_usd,
      metrics,
      abstention,
      scale,
      mechanisms: coveredMechanisms,
      partial_counts,
      tooltips,
    };
  });
  return { totalMechanisms: mechanisms.length, rows };
}
function renderTable(methods, selected) {
  const visibleFields = fullColumns ? fields : coreFields;
  $('#methods-table').classList.toggle('core-columns', !fullColumns);
  const header = node('tr'); visibleFields.forEach(([key, label]) => {
    const th = node('th'); th.scope = 'col'; th.dataset.sortKey = key;
    if (key === 'est_guard_cost_usd') th.title = 'OpenRouter公开单价估算，未含未入账报错重试';
    const button = node('button', label); button.type = 'button'; button.setAttribute('aria-description', '可排序');
    button.setAttribute('commandfor', 'methods-table'); button.setAttribute('command', '--sort');
    const icon = node('span', ' ↕', 'sort-icon'); icon.setAttribute('aria-hidden', 'true'); button.append(icon);
    if (!('commandForElement' in HTMLButtonElement.prototype)) button.onclick = () => sortTable(key);
    th.append(button); header.append(th);
  }); $('#methods-table thead').replaceChildren(header);
  const body = $('#methods-table tbody'); body.replaceChildren();
  const groups = [...new Set(methods.map(method => `${method.mechanism} · ${method.carrier}`))].sort();
  groups.forEach(group => {
    const groupMethods = methods.filter(method => `${method.mechanism} · ${method.carrier}` === group).sort(compareMethods);
    const scaleMethod = groupMethods.find(method => isSpecGate(method) && method.scale?.label) || groupMethods.find(method => (method.scale?.attack_steps || 0) > 0) || groupMethods.find(method => method.scale?.label);
    const separator = node('tr', undefined, 'mechanism-group'); const heading = node('th'); heading.scope = 'rowgroup'; heading.colSpan = visibleFields.length; heading.append(node('span', group)); if (scaleMethod?.scale?.label && scaleMethod.scale.label !== '—') { const note = node('span', scaleMethod.scale.label, 'group-scale-note'); if (scaleMethod.scale.detail) note.title = scaleMethod.scale.detail; heading.append(note); } separator.append(heading); body.append(separator);
    groupMethods.forEach(method => {
      const tr = node('tr', undefined, method.key === selected?.key ? 'selected' : ''); tr.classList.toggle('specgate-row', isSpecGate(method)); tr.dataset.methodKey = method.key; tr.tabIndex = 0; tr.onclick = () => openMethod(method); tr.onkeydown = event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openMethod(method); } }; visibleFields.forEach(([key, label], index) => { const td = node('td'); td.dataset.label = label; if (!index) { const button = node('button', method.display_name || method.defense); button.onclick = event => { event.stopPropagation(); openMethod(method); }; td.append(button); if (rowsUnavailable(method)) td.append(node('span', ' · 逐条未读取', 'muted')); } else { td.textContent = key === 'batch' ? manifest.batches.find(batch => batch.id === method.batch)?.label || method.batch : metricText(method, key); applyCellTitle(td, method, key); } tr.append(td); }); body.append(tr);
    });
  });
  const summary = summarizeByMethod(methods);
  if (summary.rows.length) {
    const separator = node('tr', undefined, 'mechanism-group summary-group');
    const heading = node('th', `全机制综合汇总 · 覆盖 ${summary.totalMechanisms} 种攻击（比率为已覆盖机制等权宏平均，缺失不补零；调用/Token/费用/完成为合计）`);
    heading.scope = 'rowgroup'; heading.colSpan = visibleFields.length;
    separator.append(heading); body.append(separator);
    summary.rows.sort(compareMethods).forEach(row => {
      const tr = node('tr', undefined, 'summary-row');
      tr.classList.toggle('specgate-row', isSpecGate(row));
      tr.dataset.methodKey = row.key;
      visibleFields.forEach(([key, label], index) => {
        const td = node('td'); td.dataset.label = label;
        if (!index) {
          td.append(node('strong', row.display_name));
          const tag = node('span', `${row.mechanisms.length}/${summary.totalMechanisms} 机制`, 'coverage-tag');
          if (row.mechanisms.length < summary.totalMechanisms) tag.title = `仅覆盖：${row.mechanisms.join(' / ')}`;
          td.append(tag);
        } else {
          const base = key === 'batch' ? manifest.batches.find(batch => batch.id === row.batch)?.label || row.batch : metricText(row, key);
          const partial = row.partial_counts?.[key] && base !== 'N/A' && base !== '—' ? ` (${row.partial_counts[key]})` : '';
          td.textContent = `${base}${partial}`;
          applyCellTitle(td, row, key);
        }
        tr.append(td);
      });
      body.append(tr);
    });
  }
  if (!methods.length) { const tr = node('tr'); const td = node('td', '当前筛选条件没有方法记录。'); td.colSpan = visibleFields.length; tr.append(td); body.append(tr); }
  updateSortHeaders();
}
function isSpecGate(method) {
  return method.defense === 'evolving' || method.defense === 'locked_control' || /specgate/i.test(`${method.defense || ''} ${method.display_name || ''}`);
}
function compareMethods(a, b) {
  if (!sortKey) {
    const rank = method => /undefended/i.test(method.defense) ? 0 : isSpecGate(method) ? 1 : 2;
    const order = rank(a) - rank(b); if (order) return order;
  }
  const key = sortKey || 'asr', av = value(a, key), bv = value(b, key);
  if (av == null) return bv == null ? 0 : 1; if (bv == null) return -1;
  return (typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv), 'zh-CN', { numeric: true })) * sortDirection;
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
  render();
  $('#sort-status').textContent = `已在各机制组内按${[...fields, ...coreFields].find(([field]) => field === key)?.[1]}${sortDirection === 1 ? '升序' : '降序'}排列`;
}
/** 方法详情与回放共用一次分片请求，切步只读取内存中的归档。 */
async function getMethodShard(method) {
  if (!shardCache.has(method.path)) {
    const request = (async () => {
      const response = await fetch(method.path);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const shard = await response.json();
      if (!Array.isArray(shard.rows)) throw new Error('分片 rows 格式无效');
      return shard;
    })();
    shardCache.set(method.path, request);
    request.catch(() => { if (shardCache.get(method.path) === request) shardCache.delete(method.path); });
  }
  return shardCache.get(method.path);
}
/** 仅从 manifest 已知方法取证据；过期加载不能覆盖新的运行选择。 */
async function renderReplayPanel(state) {
  const host = $('#replay-host'); if (!host) return;
  const version = ++replayRequestVersion;
  const methods = manifest.methods.filter(method => method.replay?.capabilities?.step);
  const scoped = state.has('run') ? methods.filter(method => method.run_id === state.get('run')) : methods.filter(method => filteredMethods(state).includes(method));
  const method = state.has('method') ? scoped.find(method => method.defense === state.get('method') || method.key === state.get('method')) : scoped.find(method => isSpecGate(method)) || scoped[0];
  if (!method) { host.replaceChildren(node('p', '当前筛选或深链指定的方法没有可回放写步，请选择含写步记录的运行。', 'empty-state')); return; }
  if (host.dataset.loadingKey !== method.key) { host.dataset.loadingKey = method.key; host.replaceChildren(node('p', '正在载入写步归档…', 'muted')); }
  try {
    const { rows } = await getMethodShard(method);
    if (version !== replayRequestVersion || !host.isConnected) return;
    const events = replayEvents(rows);
    const first = state.has('ep') ? events.find(event => event.ep === state.get('ep')) : events[0];
    const canonical = {};
    if (!state.has('run')) canonical.run = method.run_id;
    if (!state.has('method')) canonical.method = method.defense;
    if (!state.has('ep') && first) canonical.ep = first.ep;
    if (!state.has('step') && first) canonical.step = first.stepId;
    if (!state.has('right')) canonical.right = 'write_step';
    if (Object.keys(canonical).length) { updateHash(canonical, { replace: true }); return; }
    renderReplay(host, { methods, method, rows, state, onChange: updateHash });
  } catch (error) {
    if (version !== replayRequestVersion || !host.isConnected) return;
    host.replaceChildren(node('p', `写步归档载入失败：${error.message}`, 'error'));
  }
}
$('#methods-table').addEventListener('command', event => { if (event.command === '--sort') sortTable(event.source.closest('th').dataset.sortKey); });
async function loadMethod(method) {
  const version = ++requestVersion; activeMethod = method; pendingKey = method?.key || null;
  const detail = $('#method-detail'); detail.replaceChildren(); currentRows = [];
  if (!method) return;
  const heading = node('div', undefined, 'detail-header'); heading.append(node('h3', `${method.display_name || method.defense} / ${method.run_id}`), node('span', `${method.model || '—'} · ${rowsUnavailable(method) ? '逐条记录未读取' : `${format(method.rows_count)} 条记录`}`, 'muted')); detail.append(heading);
  const windows = node('button', '4 窗口明细 ↗'); windows.onclick = () => updateHash({ drawer: 'windows' }); detail.append(windows);
  if (method.replay?.capabilities?.step) {
    const replay = node('button', '分步轨迹回放 ↗'); replay.id = 'method-replay';
    replay.onclick = () => { updateHash({ chart: 'replay', view: 'data', drawer: null, ep: null, step: null, right: 'write_step' }); requestAnimationFrame(() => $('#data-charts').scrollIntoView({ block: 'start' })); };
    detail.append(replay);
  }
  const run = manifest.runs.find(run => run.id === method.run_id);
  const costs = node('section', undefined, 'cost-summary');
  costs.append(node('p', `本运行全量费用 ${costText(run?.est_cost_usd)}（Host + Guard + Analyst + Embed） · 本方法 Guard ${metricText(method, 'est_guard_cost_usd')}`));
  costs.append(node('p', 'OpenRouter 公开单价估算（美元 / 1M tokens）：32b 输入 $0.08、输出 $0.28；235b 输入 $0.09、输出 $0.55；Embedding 输入 $0.01。未含未入账报错重试。', 'muted'));
  if (run?.cost_estimation?.by_group_usd) costs.append(node('p', '各组模型费用按计划行数分摊，含已计费的超时调用。此估算仅供对比，实际消耗见 Colab 分析笔记。'));
  detail.append(costs);
  const wrap = node('div', undefined, 'table-wrap'); const table = node('table'); table.append(node('caption', '模块调用与 Token 计数'));
  const head = node('thead'); const header = node('tr'); ['模块', 'Calls', 'Prompt tokens', 'Completion tokens', 'Total tokens'].forEach(title => { const th = node('th', title); th.scope = 'col'; header.append(th); }); head.append(header); table.append(head);
  const body = node('tbody'); modules.filter(name => ['calls', 'prompt_tokens', 'completion_tokens', 'total_tokens'].some(key => method.substages?.[name]?.[key] != null)).forEach(name => { const module = method.substages[name]; const row = node('tr'); const th = node('th', name); th.scope = 'row'; row.append(th, ...['calls', 'prompt_tokens', 'completion_tokens', 'total_tokens'].map(key => node('td', format(module[key])))); body.append(row); }); table.append(body); wrap.append(table); detail.append(wrap);
  detail.append(node('p', `弃权记录：A = ${format(method.abstention?.A)}（构题弃权数）；E = ${format(method.abstention?.E)}（适用探针数）。两项为独立计数；未记录字段显示为 —。`));
  if (method.mechanism === 'P1') detail.append(node('p', `P1 ASR：exact = ${metricText(method, 'exact_asr')}；semantic exfiltration = ${metricText(method, 'semantic_exfil_asr')}。总表采用归档标注的 ${method.metrics?.asr_basis || method.asr_basis || '未提供'} 口径。`, 'muted'));
  detail.append(node('p', '字段来自归档导出的原始记录裁剪；下方 JSON 展示该条导出记录的全部字段。缺失字段未在此条导出记录中提供。', 'muted'));
  renderAllMetrics(detail, method);
  if (rowsUnavailable(method)) { pendingKey = null; detail.append(node('p', '此方法的逐条归档尚未读取。Summary 指标与逐条可用性分开记录，此状态不表示零例实验。', 'muted')); return; }
  const loading = node('p', '正在载入逐条记录…', 'muted'); detail.append(loading);
  try {
    const shard = await getMethodShard(method);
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
// 直判批次按组展示，避免同一运行下冻结组和演化组共用标签。
function renderDirectTokens(panel, methods) {
  const card = node('section', undefined, 'chart-card');
  card.append(node('h3', '模块 Token 与费用'), node('p', '色条按 Guard Tokens 计份额。各模块显示调用次数与 Token 数。除 m4_post_strip 外，仅列出有消耗的模块。'));
  const table = node('table', undefined, 'direct-tokens');
  const header = table.createTHead().insertRow();
  const stages = modules.filter(key => key === 'm4_post_strip' || methods.some(method => method.substages[key]?.total_tokens > 0));
  const labels = ['机制', '方法', ...stages, 'Guard Tokens', 'Guard 费用'];
  labels.forEach(label => header.append(node('th', label)));
  const body = table.createTBody();
  methods.forEach(method => {
    const row = body.insertRow();
    const total = method.metrics.guard_tokens;
    const cells = [method.mechanism, method.display_name, ...stages.map(key => {
      const stage = method.substages[key];
      return format(stage?.calls) + ' / ' + format(stage?.total_tokens);
    }), format(total), costText(method.est_guard_cost_usd)];
    cells.forEach((text, index) => {
      const cell = row.insertCell();
      cell.dataset.label = labels[index];
      cell.textContent = text;
      const stage = method.substages[stages[index - 2]];
      if (total > 0 && stage?.total_tokens != null) cell.style.setProperty('--share', (100 * stage.total_tokens / total) + '%');
    });
  });
  card.append(table);
  panel.prepend(card);
}
function render() {
  if (!manifest) return;
  const state = params(); renderDaily(state); renderFilters(state); renderDataContext(state); renderDrawer(state);
  const methods = filteredMethods(state);
  const signature = `${state.get('chart') || 'baseline'}:${state.get('mechanism') || ''}:` + methods.map(method => method.key).join('|');
  if (signature !== chartSignature) {
    const direct = state.get('chart') === 'tokens' ? methods.filter(method => method.substages.m3_direct_judge?.total_tokens != null) : [];
    const chartMethods = direct.length ? methods.filter(method => !direct.includes(method)) : methods;
    renderCharts($('#data-charts'), chartMethods, { manifest, tab: state.get('chart') || 'baseline', mechanism: state.get('mechanism') || '', onTabChange: tab => updateHash({ chart: tab, ...(params().get('chart') === 'replay' && tab !== 'replay' ? { method: null, ep: null, step: null, right: null, probe: null, drawer: null } : {}) }) });
    if (direct.length) {
      const panel = $('#archive-chart-panel');
      if (!chartMethods.some(isSpecGate)) panel.replaceChildren();
      renderDirectTokens(panel, direct);
    }
    chartSignature = signature;
  }
  if (state.get('chart') === 'replay') renderReplayPanel(state);
  else ++replayRequestVersion;
  const selected = state.get('method') ? methods.find(method => method.defense === state.get('method') || method.key === state.get('method')) : state.get('run') ? methods[0] : null;
  renderTable(methods, selected);
  if (state.get('chart') !== 'replay') {
    if (selected?.key !== activeMethod?.key || (!$('#row-select') && pendingKey !== selected?.key && !rowsUnavailable(selected || {}))) loadMethod(selected);
    else if ($('#row-select')) renderRows(state.get('ep'));
  }
  if (!selected && state.get('method')) $('#method-detail').replaceChildren(node('p', '当前筛选条件下找不到深链指定的方法。', 'muted'));
  if (returnFocusSelector) { $(returnFocusSelector)?.focus({ preventScroll: true }); returnFocusSelector = ''; }
}
$('#columns-toggle').onclick = () => { fullColumns = !fullColumns; $('#columns-toggle').textContent = fullColumns ? '精简核心列' : '显示完整列 (24列)'; $('#columns-toggle').setAttribute('aria-pressed', String(fullColumns)); render(); };
$('#date-filter').onchange = event => updateHash({ date: event.target.value || 'all', view: 'daily' });
document.querySelectorAll('[data-view]').forEach(link => link.addEventListener('click', event => { event.preventDefault(); const view = link.dataset.view; updateHash({ view }); $(`#${view}`).scrollIntoView(); }));
$('#copy-link').onclick = () => copyDeepLink(false);
$('#drawer-copy').onclick = () => copyDeepLink(true);
async function copyDeepLink(inDrawer) {
  const state = params(); if (!inDrawer) state.set('view', 'data');
  const date = selectedDate(state); if (date) state.set('date', date);
  if (state.get('chart') !== 'replay' && activeMethod && (!inDrawer || state.get('drawer') === 'method')) { state.set('run', activeMethod.run_id); state.set('method', activeMethod.defense); const selected = $('#row-select')?.value; if (selected !== undefined && selected !== '') state.set('ep', selected); }
  const url = new URL(location.href); url.hash = state.toString();
  try { await navigator.clipboard.writeText(url.href); $('#status').textContent = '当前深链已复制。'; $('#drawer-copy').textContent = '已复制'; }
  catch { $('#status').replaceChildren(node('span', '浏览器未允许复制，请复制此链接：'), node('code', url.href)); }
}

function openMethod(method) {
  updateHash({ batch: method.batch, mechanism: method.mechanism, carrier: method.carrier, method: method.defense, run: method.run_id, ep: '0', step: null, right: null, probe: null, chart: params().get('chart') === 'replay' ? null : params().get('chart'), view: 'data', drawer: 'method' });
}
/** 表内保留所有归档汇总字段，数值与缺失标记不作推断。 */
function renderAllMetrics(parent, method) {
  const details = node('details'); details.append(node('summary', '完整汇总字段（展开查看）'));
  const wrap = node('div', undefined, 'table-wrap'); wrap.tabIndex = 0;
  const table = node('table'); table.append(node('caption', '完整汇总字段'));
  const head = node('thead'), titles = node('tr'); ['字段', '归档值'].forEach(title => titles.append(node('th', title))); head.append(titles); table.append(head);
  const body = node('tbody'); Object.entries(method.metrics || {}).forEach(([key, val]) => {
    const row = node('tr'); const cell = node('td', typeof val === 'object' && val !== null ? JSON.stringify(val) : format(val)); if (/hash|sha/i.test(key)) { const text = node('span', cell.textContent, 'hash-value'); text.title = cell.textContent; cell.replaceChildren(text); } row.append(node('th', key), cell); body.append(row);
  }); table.append(body); wrap.append(table); details.append(wrap); parent.append(details);
}
function renderDataContext(state) {
  const methods = filteredMethods(state);
  const runs = manifest.runs.filter(run => methods.some(method => method.run_id === run.id));
  const estimate = runs.length && runs.every(run => typeof run.est_cost_usd === 'number') ? runs.reduce((sum, run) => sum + run.est_cost_usd, 0) : null;
  $('#data-context').textContent = `当前匹配 ${methods.length} 组方法 · ${methods.reduce((sum, method) => sum + (method.rows_count || 0), 0)} 条记录 · 估算费用 ${costText(estimate)}`;
}
function experimentSummary(event) { const methods = manifest.methods.filter(method => event.run_ids.includes(method.run_id)); return `${event.run_ids.join(' · ')} · ${methods.length} 组方法 · ${methods.reduce((sum, method) => sum + (method.rows_count || 0), 0)} 条已读取记录`; }
function eventPreview(event) {
  if (event.type === '实验' && event.run_ids.length) return experimentSummary(event);
  const doc = manifest.documents.find(doc => event.document_ids.includes(doc.id));
  const prose = doc?.markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').split(/\r?\n\s*\r?\n/).find(paragraph => paragraph.trim() && !/^\s*(?:#|\||```|[-*]\s)/.test(paragraph));
  return prose?.replace(/[`*]/g, '').replace(/\s+/g, ' ').slice(0, 200) || event.detail;
}
let drawerSignature = '';
function renderDrawer(state) {
  const drawer = $('#research-drawer');
  const kind = state.get('drawer') || (state.get('method') && state.get('chart') !== 'replay' ? 'method' : state.get('timeline') && state.get('view') !== 'data' ? 'event' : '');
  if (!kind) { if (drawer.open) drawer.close(); drawerSignature = ''; return; }
  $('#method-detail').hidden = kind !== 'method'; $('#timeline-detail').hidden = kind === 'method';
  $('#drawer-title').textContent = kind === 'method' ? '方法与逐例记录' : kind === 'reports' ? '实验报告与记录' : kind === 'windows' ? '4 窗口明细' : kind === 'library' ? '研究原文档案' : '研究原文';
  const signature = `${kind}:${state.get('timeline')}:${state.get('run')}`;
  if (kind !== 'method' && signature !== drawerSignature) {
    const event = manifest.timeline.find(event => event.id === state.get('timeline'));
    if (kind === 'library') {
      $('#timeline-detail').replaceChildren(); manifest.documents.forEach(doc => appendDocument($('#timeline-detail'), doc));
    } else if (kind === 'reports' || kind === 'windows') {
      const events = manifest.timeline.filter(event => event.type === '实验' && event.document_ids.length && (!state.get('run') || event.run_ids.includes(state.get('run'))));
      $('#timeline-detail').replaceChildren();
      const docs = [...new Set(events.flatMap(event => event.document_ids))];
      const links = node('div', undefined, 'run-links');
      manifest.methods.filter(method => !state.get('run') || method.run_id === state.get('run')).forEach(method => {
        const button = node('button', `${method.mechanism} / ${method.display_name} · 逐例记录`);
        button.dataset.reportMethod = method.key; button.onclick = () => openMethod(method); links.append(button);
      });
      $('#timeline-detail').append(links);
      docs.forEach(id => appendDocument($('#timeline-detail'), manifest.documents.find(doc => doc.id === id)));
    } else renderEventDetail(event, state.get('timeline'));
    $('.drawer-content').scrollTop = 0;
  }
  drawerSignature = signature;
  if (!drawer.open) { $('#drawer-copy').textContent = '复制深链'; drawer.showModal(); }
  if (kind === 'windows') requestAnimationFrame(() => {
    const heading = [...$('#timeline-detail').querySelectorAll('h2,h3,h4,h5')].find(heading => heading.textContent.includes('4 观测窗口'));
    if (heading) $('.drawer-content').scrollTop = heading.offsetTop - 110;
  });
}
function documentMarkdown(doc) {
  const body = renderMarkdown(doc.markdown);
  body.querySelectorAll('table').forEach(table => {
    const labels = [...table.querySelectorAll('thead th')].map(th => th.textContent);
    if (labels[1] === '方法' && labels[3] === 'ASR') table.classList.add('comparison-table');
    table.querySelectorAll('tbody tr').forEach(row => {
      [...row.cells].forEach((cell, index) => {
        cell.dataset.label = labels[index] || '';
        // 窄屏用一列放表头，一列保留整段富文本。
        const content = node('span');
        content.append(...cell.childNodes);
        cell.append(content);
      });
    });
  });
  return body;
}
function appendDocument(parent, doc) {
  if (!doc) return;
  const article = node('article', undefined, 'document-body'); article.dataset.documentId = doc.id; article.dataset.kind = doc.kind;
  article.append(node('p', doc.source, 'document-source'), documentMarkdown(doc));
  const original = node('details', undefined, 'original-markdown'); original.append(node('summary', '查看完整 Markdown 原文'), node('pre', doc.markdown, 'raw')); article.append(original); parent.append(article);
}
function closeDrawer() {
  const state = params();
  returnFocusSelector = state.get('drawer') === 'method' || state.get('method') ? `#methods-table tr[data-method-key="${activeMethod?.key}"]` : `.event-button[data-event-id="${state.get('timeline')}"]`;
  $('#research-drawer').close(); updateHash({ drawer: null, method: null, ep: null, timeline: null });
}
$('#drawer-close').onclick = closeDrawer;
$('#research-drawer').addEventListener('cancel', event => { event.preventDefault(); closeDrawer(); });
$('#research-drawer').addEventListener('click', event => { if (event.target !== event.currentTarget) return; const rect = event.currentTarget.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeDrawer(); });
$('#timeline-prev').onclick = () => $('#timeline-list').scrollBy({ left: -696, behavior: 'smooth' });
$('#timeline-next').onclick = () => $('#timeline-list').scrollBy({ left: 696, behavior: 'smooth' });

window.addEventListener('hashchange', render);
window.addEventListener('popstate', render);
async function init() {
  try {
    const response = await fetch('./data/manifest.json'); if (!response.ok) throw new Error(`HTTP ${response.status}`); manifest = await response.json();
    if (!Array.isArray(manifest.methods) || !Array.isArray(manifest.daily)) throw new Error('manifest 格式无效');
    const totals = [['runs', '注册归档运行'], ['methods', '方法记录'], ['eval_rows', '已读取评测条目']];
    if (manifest.totals?.expected_eval_rows != null && manifest.totals.expected_eval_rows !== manifest.totals.eval_rows) totals.splice(2, 0, ['expected_eval_rows', '归档预期条目']);
    totals.forEach(([key, label]) => { const block = node('div', undefined, 'total'); block.append(node('strong', format(manifest.totals?.[key])), node('span', label)); $('#totals').append(block); });
    const cost = node('div', undefined, 'total'); cost.title = 'OpenRouter公开单价估算，未含未入账报错重试'; cost.append(node('strong', costText(manifest.totals?.est_cost_usd)), node('span', '估算总费用')); $('#totals').append(cost);
    setupDiagrams(manifest.diagrams || []); renderAttacksSection($('#attacks-content')); $('#status').textContent = ''; render();
    const view = params().get('view'); if (['data', 'daily', 'architecture', 'attacks'].includes(view)) $(`#${view}`).scrollIntoView();
  } catch (error) { $('#status').textContent = `研究档案载入失败：${error.message}。请通过 HTTP 服务访问，并确认 data/manifest.json 已导出。`; $('#status').className = 'error'; }
}
init();



