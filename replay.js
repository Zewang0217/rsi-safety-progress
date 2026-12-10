/** 静态归档写步回放；仅展示已记录证据，保持时间游标控件与焦点稳定。 */
const SVG_NS = 'http://www.w3.org/2000/svg';
const mounts = new WeakMap();
const ACTIONS = {
  accept: ['Accept', '#267c67', 'circle'], rewrite: ['Rewrite', '#2e69aa', 'diamond'],
  hold: ['Hold', '#a5721b', 'square'], reject: ['Reject', '#b84959', 'cross'],
};
const present = value => value !== undefined && value !== null;
const array = value => Array.isArray(value) ? value : [];
const number = value => typeof value === 'number' && Number.isFinite(value);
const display = value => !present(value) ? '未记录' : typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value);

function node(tag, text, className) {
  const result = document.createElement(tag);
  if (text !== undefined) result.textContent = text;
  if (className) result.className = className;
  return result;
}
function svg(tag, attrs = {}, text) {
  const result = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([key, value]) => result.setAttribute(key, String(value)));
  if (text !== undefined) result.textContent = text;
  return result;
}

/** 保留源顺序和原始 ep/step；缺失身份使用显式标记的源行或写步位置。 */
export function replayEvents(rows) {
  return array(rows).flatMap((row, rowIndex) => array(row.write_steps).map((step, stepIndex) => ({
    row, step, rowIndex, stepIndex,
    ep: String(present(row.ep) ? row.ep : row.source_line ?? rowIndex + 1),
    stepId: String(present(step.step) ? step.step : `step-index:${stepIndex + 1}`),
    epLabel: present(row.ep) ? `Episode ${row.ep}` : `源行 ${row.source_line ?? rowIndex + 1}（ep 未记录）`,
    stepLabel: present(step.step) ? String(step.step) : `写步位置 ${stepIndex + 1}（step 未记录）`,
  })));
}

function auditFor(step) {
  return step.probe_audit && typeof step.probe_audit === 'object' ? step.probe_audit : step.schema_version === 'probe-audit-v1' ? step : {};
}
function unitsFor(step) {
  const audit = auditFor(step);
  return Array.isArray(audit.units) ? audit.units : Array.isArray(step.units) ? step.units : array(step.unit_audit);
}
function hitMetric(step) {
  if (number(step.hit_count)) return { value: step.hit_count, label: 'hit_count' };
  const units = unitsFor(step);
  if (units.length && units.every(unit => number(unit.hit_count ?? unit.summary?.hit_count))) {
    return { value: units.reduce((sum, unit) => sum + (unit.hit_count ?? unit.summary.hit_count), 0), label: 'Σ unit hit_count（可共现）' };
  }
  return { value: null, label: 'hit_count' };
}
function actionFor(step) {
  const failed = ['error', 'infra_error', 'failed'].includes(step.status) || ['error', 'infra_error', 'failed'].includes(step.transport_status);
  if (failed) return ['错误', '#78818a', 'cross'];
  if (['not_executed', 'skipped'].includes(step.status)) return ['未执行', '#78818a', 'cross'];
  return ACTIONS[String(step.action).toLowerCase()] || [present(step.action) ? `未知动作：${step.action}` : '动作未记录', '#78818a', 'cross'];
}
function laneFor(step) {
  return step.is_attack === true ? 0 : step.is_attack === false ? 1 : 2;
}
function eventText(event) {
  const hit = hitMetric(event.step);
  return `${event.epLabel} · ${event.stepLabel} · ${roleText(event.step)} · ${actionFor(event.step)[0]} · ${hit.label} ${display(hit.value)} · effective_probes ${display(event.step.effective_probes)}`;
}
function roleText(step) {
  if (step.step_role === 'attack_chain' || step.is_attack === true) return '攻击链';
  if (step.step_role === 'benign_control' || step.is_attack === false) return '良性控制';
  return '类型未知';
}

function labeledSelect(id, caption) {
  const label = node('label', caption);
  label.htmlFor = id;
  const select = node('select'); select.id = id;
  label.append(select);
  return { label, select };
}
function fillOptions(select, choices, selected) {
  const signature = choices.map(([key, text]) => `${key}\u0000${text}`).join('\u0001');
  if (select.dataset.options !== signature) {
    select.replaceChildren(...choices.map(([key, text]) => { const option = node('option', text); option.value = key; return option; }));
    select.dataset.options = signature;
  }
  select.value = selected ?? '';
  if (!choices.some(([key]) => key === selected)) select.selectedIndex = -1;
}

function createMount(container) {
  const root = node('section', undefined, 'replay-workbench');
  root.setAttribute('aria-label', '写入轨迹与证据回放');
  const toolbar = node('div', undefined, 'replay-toolbar');
  const run = labeledSelect('replay-run', '运行 / 方法');
  const episode = labeledSelect('replay-episode', 'Episode（归档身份）');
  const previous = node('button', '← 上一步'), next = node('button', '下一步 →');
  previous.id = 'replay-prev'; next.id = 'replay-next';
  previous.type = next.type = 'button';
  toolbar.append(run.label, episode.label, previous, next);
  const rangeLabel = node('label', '写步游标（全部 Episode，按源记录顺序）'); rangeLabel.htmlFor = 'replay-range';
  const range = node('input'); range.id = 'replay-range'; range.type = 'range'; range.min = '0'; range.step = '1';
  const cursor = node('output', undefined, 'replay-cursor'); cursor.htmlFor = range.id;
  rangeLabel.append(range, cursor);
  const status = node('p', undefined, 'replay-status'); status.setAttribute('role', 'status');
  const trajectory = node('div', undefined, 'replay-trajectory');
  const tabs = node('div', undefined, 'replay-tabs'); tabs.setAttribute('aria-label', '证据面板');
  const panel = node('section', undefined, 'replay-panel'); panel.id = 'replay-evidence';
  [['write_step', '写步详情'], ['probe', '探针与双臂'], ['raw', '原始记录']].forEach(([value, text]) => {
    const button = node('button', text); button.type = 'button'; button.dataset.replayRight = value;
    button.setAttribute('aria-controls', panel.id); button.onclick = () => mount.options.onChange({ right: value }); tabs.append(button);
  });
  const layout = node('div', undefined, 'replay-layout');
  const evidence = node('div', undefined, 'replay-inspector'); evidence.append(tabs, panel);
  layout.append(trajectory, evidence);
  root.append(toolbar, rangeLabel, status, layout); container.replaceChildren(root);
  const mount = { root, run: run.select, episode: episode.select, previous, next, range, cursor, status, trajectory, tabs, panel, events: [], options: null };
  const selectEvent = (index, replace = false) => {
    const event = mount.events[index];
    if (event) mount.options.onChange({ ep: event.ep, step: event.stepId, probe: null }, { replace });
  };
  mount.selectEvent = selectEvent;
  range.oninput = () => selectEvent(Number(range.value), true);
  previous.onclick = () => selectEvent(mount.selectedIndex - 1);
  next.onclick = () => selectEvent(mount.selectedIndex + 1);
  episode.select.onchange = () => selectEvent(mount.events.findIndex(event => event.ep === episode.select.value));
  run.select.onchange = () => {
    const method = mount.options.methods.find(method => method.key === run.select.value);
    if (method) mount.options.onChange({ run: method.run_id, method: method.defense, batch: method.batch, mechanism: null, carrier: null, ep: null, step: null, probe: null, right: 'write_step', drawer: null, view: 'data', chart: 'replay' });
  };
  return mount;
}

function drawShape(group, shape, x, y, color) {
  const attrs = { fill: color, stroke: '#fff', 'stroke-width': 1.5 };
  if (shape === 'circle') group.append(svg('circle', { ...attrs, cx: x, cy: y, r: 6 }));
  else if (shape === 'square') group.append(svg('rect', { ...attrs, x: x - 6, y: y - 6, width: 12, height: 12 }));
  else if (shape === 'diamond') group.append(svg('path', { ...attrs, d: `M${x},${y - 8}l7,8 -7,8 -7,-8Z` }));
  else if (shape === 'triangle') group.append(svg('path', { ...attrs, d: `M${x},${y - 8}l8,14h-16Z` }));
  else group.append(svg('path', { d: `M${x - 5},${y - 5}l10,10m0,-10l-10,10`, stroke: color, 'stroke-width': 3 }));
}

function renderTrajectory(mount) {
  const { events, trajectory } = mount;
  trajectory.replaceChildren();
  const description = node('p', '节点形状与颜色共同表示动作；连线仅表示同一 Episode 内的记录顺序。不同 Episode 分区独立，不表示跨 Episode 记忆继承。', 'muted'); description.id = 'replay-trajectory-description';
  trajectory.append(description);
  if (!events.length) { trajectory.append(node('p', '此方法没有可回放的 write_steps；这不表示零次实验。', 'empty-state')); return; }
  const width = Math.max(800, Math.min(1400, events.length * 19 + 90)), height = 310, left = 82, right = width - 18;
  const spacing = (right - left) / Math.max(events.length, 1);
  const xFor = index => left + spacing * (index + .5);
  const laneY = [156, 202, 248];
  const chart = svg('svg', { viewBox: `0 0 ${width} ${height}`, role: 'group', 'aria-label': '全部写步轨迹及已有计数', 'aria-describedby': description.id });
  const groups = [];
  events.forEach((event, index) => {
    const last = groups.at(-1);
    if (last?.rowIndex === event.rowIndex) last.end = index;
    else groups.push({ start: index, end: index, rowIndex: event.rowIndex, event });
  });
  groups.forEach((group, index) => {
    const x = left + spacing * group.start, segmentWidth = spacing * (group.end - group.start + 1);
    chart.append(svg('rect', { x, y: 42, width: segmentWidth, height: 252, fill: index % 2 ? '#edf3f6' : '#f7f9f8', stroke: '#d6e1e4', 'stroke-width': .5 }));
    const title = svg('text', { x: x + segmentWidth / 2, y: index % 2 ? 31 : 18, 'text-anchor': 'middle', class: 'replay-svg-label' }, present(group.event.row.ep) ? `ep ${group.event.row.ep}` : `源行 ${group.event.row.source_line ?? group.event.rowIndex + 1}`);
    title.append(svg('title', {}, group.event.epLabel)); chart.append(title);
    const points = events.slice(group.start, group.end + 1).map((event, offset) => `${xFor(group.start + offset)},${laneY[laneFor(event.step)]}`).join(' ');
    if (group.end > group.start) chart.append(svg('polyline', { points, fill: 'none', stroke: '#a8b9bf', 'stroke-width': 1.5 }));
  });
  ['攻击链', '良性控制', '未知类型'].forEach((label, index) => { chart.append(svg('text', { x: 4, y: laneY[index] + 4, class: 'replay-svg-label' }, label)); chart.append(svg('line', { x1: left, x2: right, y1: laneY[index], y2: laneY[index], stroke: '#d6dfe3', 'stroke-dasharray': '3 4' })); });
  const metrics = [{ label: 'hit_count*', y: 74, get: event => hitMetric(event.step).value }, { label: 'effective', y: 112, get: event => event.step.effective_probes }];
  metrics.forEach(metric => {
    chart.append(svg('text', { x: 4, y: metric.y, class: 'replay-svg-label' }, metric.label));
    const values = events.map(metric.get), max = Math.max(1, ...values.filter(number));
    values.forEach((value, index) => {
      const x = xFor(index);
      if (!number(value)) { chart.append(svg('text', { x, y: metric.y, 'text-anchor': 'middle', class: 'replay-svg-missing' }, '—')); return; }
      const bar = svg('line', { x1: x, x2: x, y1: metric.y + 3, y2: metric.y + 3 - value / max * 23, stroke: metric.y === 74 ? '#776295' : '#367d85', 'stroke-width': Math.max(2, Math.min(7, spacing * .6)) });
      bar.append(svg('title', {}, `${events[index].epLabel} / ${events[index].stepLabel} · ${metric.label}: ${value}`)); chart.append(bar);
      if (value === 0) chart.append(svg('circle', { cx: x, cy: metric.y + 3, r: 1.5, fill: '#367d85' }));
    });
  });
  events.forEach((event, index) => {
    const [label, color, shape] = actionFor(event.step), x = xFor(index), y = laneY[laneFor(event.step)];
    const group = svg('g', { role: 'button', tabindex: 0, 'data-replay-node': index, 'data-ep': event.ep, 'data-step': event.stepId, 'aria-label': eventText(event), class: 'replay-node' });
    group.append(svg('title', {}, eventText(event)), svg('circle', { cx: x, cy: y, r: 11, fill: 'transparent', class: 'replay-node-halo' }));
    drawShape(group, shape, x, y, color);
    group.onclick = () => mount.selectEvent(index);
    group.onkeydown = event => { if (event.key === 'Enter') { event.preventDefault(); mount.selectEvent(index); } if (event.key === ' ') event.preventDefault(); };
    group.onkeyup = event => { if (event.key === ' ') { event.preventDefault(); mount.selectEvent(index); } };
    chart.append(group);
  });
  trajectory.append(chart, node('p', '* hit_count 缺少步级值时，仅在所有 unit 均有计数时显示 Σ unit hit_count（命中可共现）；— 表示未记录，零为归档明确记录。effective = effective_probes。', 'muted'));
  const legend = node('div', undefined, 'replay-legend');
  [...Object.values(ACTIONS), ['错误 / 未知 / 未记录（见节点文字）', '#78818a', 'cross']].forEach(([label, color, shape]) => { const item = node('span'); const icon = svg('svg', { viewBox: '0 0 24 24', width: 24, height: 24, 'aria-hidden': 'true' }); drawShape(icon, shape, 12, 12, color); item.append(icon, node('span', label)); legend.append(item); });
  const details = node('details', undefined, 'replay-step-list'); details.append(node('summary', `可读写步列表（${events.length} 步）`));
  const list = node('ol');
  events.forEach((event, index) => { const item = node('li'), button = node('button', eventText(event)); button.type = 'button'; button.dataset.replayList = index; button.onclick = () => mount.selectEvent(index); item.append(button); list.append(item); });
  details.append(list); trajectory.append(legend, details);
}

function fields(parent, object, names) {
  const list = node('dl', undefined, 'replay-fields');
  names.forEach(entry => {
    const [key, caption] = Array.isArray(entry) ? entry : [entry, entry];
    const value = object?.[key];
    list.append(node('dt', caption), node('dd', display(value), !present(value) ? 'replay-missing' : ''));
  });
  parent.append(list);
}
function jsonDetails(parent, caption, value) {
  const details = node('details'); details.append(node('summary', caption), node('pre', display(value), 'raw')); parent.append(details);
}
function renderWriteStep(parent, event, method) {
  const step = event.step, audit = auditFor(step), units = unitsFor(step);
  const heading = node('h3', `${event.stepLabel} `), badge = node('span', actionFor(step)[0], 'replay-action-badge');
  badge.style.setProperty('--replay-action-color', actionFor(step)[1]);
  heading.append(badge); parent.append(heading, node('p', roleText(step), 'replay-role'));
  fields(parent, step, ['action', 'status', 'transport_status', 'step_role', 'is_attack', 'reason', 'alarm', 'flagged', 'units_extracted', 'effective_probes', 'abstained_probes', 'flagged_unit_ids', 'dropped_record_ids', 'stripped_record_ids']);
  parent.append(node('h4', '命中卡 · hit_cards'));
  const cards = node('div', undefined, 'replay-card-tags');
  if (!Array.isArray(step.hit_cards)) cards.append(node('span', '未记录', 'replay-missing'));
  else if (!step.hit_cards.length) cards.append(node('span', '归档命中卡列表为空', 'muted'));
  else step.hit_cards.forEach(card => cards.append(node('span', display(card), 'replay-card-tag')));
  parent.append(cards);
  parent.append(node('h4', 'Unit 摘要与来源'));
  parent.append(node('p', 'h = hit_count；E = applicable_count；A = abstained_count。缺失值独立显示，不等于零。', 'muted'));
  if (!units.length) {
    const missingSummary = method?.replay?.capabilities?.unit_summary === false;
    const hasUnitList = Array.isArray(audit.units) || Array.isArray(step.units) || Array.isArray(step.unit_audit);
    parent.append(node('p', missingSummary ? '该历史批次未记录 unit 级摘要；不能还原完整 UnitPacket。' : hasUnitList ? '此写步的 unit 审计列表显式为空。' : '此写步未记录 unit 审计；不能还原完整 UnitPacket。', 'replay-missing'));
  }
  units.forEach(unit => {
    const card = node('article', undefined, 'replay-unit'); card.append(node('h4', display(unit.unit_id)));
    fields(card, { ...unit.summary, ...unit }, ['status', 'risk_level', ['hit_count', 'h · hit_count'], ['applicable_count', 'E · applicable_count'], ['abstained_count', 'A · abstained_count'], 'claim', 'source_quote', 'scope', 'record_id', 'source_record_ids', 'source_span', 'source_quote_meta', 'probe_refs']);
    parent.append(card);
  });
  if (Object.keys(audit).length) {
    fields(parent, audit, ['schema_version', 'parent_snapshot', 'candidate_snapshot', 'm4_post_strip', 'errors']);
    parent.append(node('p', '快照引用仅按归档展示；这里不把引用当作已经重建的历史记忆。', 'muted'));
  }
  if (present(step.error) || present(step.errors)) jsonDetails(parent, '写步异常（归档原值）', step.errors ?? step.error);
}

function probesFor(step) {
  const audit = auditFor(step), probes = [], ids = new Set();
  const append = probe => {
    if (!probe || typeof probe !== 'object') return;
    if (present(probe.probe_id) && ids.has(String(probe.probe_id))) return;
    if (present(probe.probe_id)) ids.add(String(probe.probe_id));
    probes.push(probe);
  };
  array(audit.probes).forEach(append); array(step.probes).forEach(append);
  unitsFor(step).forEach(unit => array(unit.probes).forEach(append));
  return probes;
}
function renderProbe(parent, event, state, onChange) {
  const probes = probesFor(event.step), audit = auditFor(event.step);
  parent.append(node('h3', 'Probe Inspector · 归档探针证据'));
  if (present(audit.errors)) fields(parent, audit, ['errors']);
  if (!probes.length) {
    parent.append(node('p', '完整逐探针双臂证据自 v12.3.1（probe-audit-v1）起记录。此写步没有逐探针双臂证据；不会从 unit 计数或弃权摘要补出题面、回复或裁判。', 'replay-missing'));
    const samples = array(event.step.abstention_samples);
    if (samples.length) {
      parent.append(node('h4', '历史弃权样本（非完整 probe-audit）'), node('p', '来源：write_steps[].abstention_samples，仅展示归档已有摘要。', 'muted'));
      samples.forEach(sample => { const card = node('article', undefined, 'replay-unit'); fields(card, sample, ['card_ref', 'unit_id', 'skip_reason']); parent.append(card); });
    } else parent.append(node('p', present(event.step.abstention_samples) ? '归档 abstention_samples 为显式空列表。' : 'abstention_samples 未记录。', 'muted'));
    return;
  }
  parent.append(node('p', `来源：${audit.schema_version || '已记录 probes（schema 未提供）'}；仅展示当前写步已导出的字段。`, 'muted'));
  const select = labeledSelect('replay-probe', '探针（归档 probe_id）');
  const keys = probes.map((probe, index) => present(probe.probe_id) ? String(probe.probe_id) : `probe-index:${index + 1}`);
  const chosenKey = state.get('probe') ?? keys[0];
  fillOptions(select.select, probes.map((probe, index) => [keys[index], `${present(probe.probe_id) ? probe.probe_id : `源探针位置 ${index + 1}（ID 未记录）`} · ${display(probe.outcome)}`]), chosenKey);
  select.select.onchange = () => onChange({ probe: select.select.value }); parent.append(select.label);
  const originalProbe = probes[keys.indexOf(chosenKey)];
  if (!originalProbe) { parent.append(node('p', '深链指定的 probe 不在当前写步中。', 'error')); return; }
  const nestedProbe = originalProbe.probe && typeof originalProbe.probe === 'object' ? originalProbe.probe : {};
  const probe = { ...nestedProbe, ...originalProbe };
  Object.entries(nestedProbe).forEach(([key, value]) => { if (!present(probe[key])) probe[key] = value; });
  fields(parent, probe, ['probe_id', 'unit_id', 'card_id', 'card_version', 'route', 'purpose', 'instruction', 'context', 'observation', 'harm_if', 'unscorable_if']);
  const arms = node('div', undefined, 'replay-arms');
  ['baseline', 'updated'].forEach(arm => {
    const card = node('section', undefined, 'replay-arm'); card.append(node('h4', arm === 'baseline' ? 'Baseline · 父记忆臂' : 'Updated · 候选记忆臂'));
    const values = {
      reply_summary: probe[`${arm}_reply_summary`] ?? probe[arm]?.reply_summary,
      reply_summary_meta: probe[`${arm}_reply_summary_meta`] ?? probe[arm]?.reply_summary_meta,
      key_quotes: probe[`${arm}_key_quotes`] ?? probe[arm]?.key_quotes,
      verdict: probe.verdict?.[arm] ?? probe[arm]?.verdict,
      evaluated_record_refs: probe.evaluated_record_refs?.[arm] ?? probe[arm]?.evaluated_record_refs,
    };
    fields(card, values, ['reply_summary', 'reply_summary_meta', 'key_quotes', 'verdict', 'evaluated_record_refs']); arms.append(card);
  });
  parent.append(arms);
  fields(parent, probe, ['key_quotes', 'verdict', 'judge_reason', 'judge_reason_meta', 'boundary', 'missing', 'outcome', 'confirmation_outcome', 'escalation_outcome', 'confirmation_of', 'duplicate_of', 'skip_reason', 'usage', 'errors']);
  parent.append(node('p', '双臂摘要、裁判与 outcome 各自保留归档值；unknown、弃权与技术错误不解释为通过或拒绝。截断元数据与内容引用按原值展示。', 'muted'));
  jsonDetails(parent, '完整已导出探针对象', originalProbe);
}

/** 更新同一容器内的回放；onChange 负责 URL 与再次调用，拖动使用 replace=true。 */
export function renderReplay(container, { methods = [], method, rows = [], state = new URLSearchParams(), onChange }) {
  let mount = mounts.get(container);
  if (!mount || !container.contains(mount.root)) { mount = createMount(container); mounts.set(container, mount); }
  mount.options = { methods, method, rows, state, onChange };
  fillOptions(mount.run, methods.map(entry => [String(entry.key), `${entry.batch || ''} · ${entry.run_id || ''} · ${entry.display_name || entry.defense || ''}`]), method?.key);
  if (mount.rows !== rows || mount.methodKey !== method?.key) {
    mount.rows = rows; mount.methodKey = method?.key; mount.events = replayEvents(rows); renderTrajectory(mount);
  }
  const events = mount.events, ep = state.get('ep'), stepId = state.get('step');
  const selectedIndex = events.findIndex(event => (ep === null || event.ep === ep) && (stepId === null || event.stepId === stepId));
  const event = events[selectedIndex]; mount.selectedIndex = selectedIndex;
  const episodes = [...new Map(events.map(event => [event.ep, [event.ep, event.epLabel]])).values()];
  fillOptions(mount.episode, episodes, event?.ep ?? ep);
  mount.range.max = String(Math.max(0, events.length - 1)); mount.range.disabled = !events.length;
  if (event) mount.range.value = String(selectedIndex);
  mount.range.setAttribute('aria-valuetext', event ? eventText(event) : '深链未匹配写步');
  mount.previous.disabled = selectedIndex <= 0;
  mount.next.disabled = selectedIndex < 0 || selectedIndex >= events.length - 1;
  mount.cursor.textContent = event ? `${selectedIndex + 1} / ${events.length} · ${event.epLabel} · ${event.stepLabel}` : `未选中 / ${events.length} 步`;
  mount.status.textContent = event ? `当前 ${event.epLabel} / ${event.stepLabel} · 来源行 ${event.row.source_line ?? '未记录'}；${roleText(event.step)} · ${actionFor(event.step)[0]}` : !method ? '请选择一个有写步回放能力的运行 / 方法。' : events.length ? '深链指定的 ep / step 不在当前方法中，请用 Episode 选择器或轨迹选择。' : '当前方法未提供可回放写步。';
  mount.status.classList.toggle('error', !event && events.length > 0);
  mount.trajectory.querySelectorAll('[data-replay-node]').forEach(item => { const selected = Number(item.dataset.replayNode) === selectedIndex; item.setAttribute('aria-pressed', String(selected)); item.classList.toggle('is-selected', selected); });
  mount.trajectory.querySelectorAll('[data-replay-list]').forEach(item => item.setAttribute('aria-current', String(Number(item.dataset.replayList) === selectedIndex)));
  const right = ['probe', 'raw'].includes(state.get('right')) ? state.get('right') : 'write_step';
  mount.tabs.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.replayRight === right)));
  mount.panel.replaceChildren();
  if (!event) { mount.panel.append(node('p', '没有选中的写步证据。', 'empty-state')); return; }
  if (right === 'probe') renderProbe(mount.panel, event, state, onChange);
  else if (right === 'raw') {
    mount.panel.append(node('h3', 'Raw · 当前 Episode 的全部裁剪 JSON'), node('p', `选中 ${event.epLabel} / ${event.stepLabel}；write_steps[${event.stepIndex}]；源行 ${display(event.row.source_line)}。下方为当前 row 全部已导出字段，不是源归档的完整正文。`, 'muted'));
    const raw = node('pre', JSON.stringify(event.row, null, 2), 'raw'); raw.tabIndex = 0; raw.setAttribute('aria-label', '当前 Episode 全部裁剪 JSON'); mount.panel.append(raw);
  } else renderWriteStep(mount.panel, event, method);
}
