/** 只读归档图表；按批次与运行展示原始指标，禁止跨机制汇总比率或把缺值画成零。 */
const SVG_NS = 'http://www.w3.org/2000/svg';
const COLORS = {
  asr: '#bd435c', semantic: '#a76309', utility: '#167b76', episode: '#2464a8',
  step: '#167b76', abstention: '#a76309', track: '#e5eaf1', grid: '#d4dce6',
  emphasis: '#ecf3ff', synth: '#a43d19',
};
const MODULES = [
  ['m1_extract', '#456b89'], ['m2_route_b', '#9173b8'], ['m2_synth', COLORS.synth], ['m2_quality', '#7057c2'],
  ['m3_rollout', '#1c827b'], ['m3_judge', '#63863c'], ['m4_strip', '#bc8b2d'], ['m4_rewrite_strip', '#c34e28'], ['m4_post_strip', '#c26c80'],
  ['m5_online_evolve', '#697383'],
];
const WIDTH = 1040;
let chartSequence = 0;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function svgElement(tag, attributes = {}, text) {
  const node = document.createElementNS(SVG_NS, tag);
  Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value));
  if (text !== undefined) node.textContent = text;
  return node;
}

function metric(method, key) {
  return method[key] ?? method.metrics?.[key];
}

function isNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function count(value) {
  return isNumber(value) ? value.toLocaleString('en-US') : '—';
}

function percentage(value) {
  return isNumber(value) ? `${(value * 100).toFixed(1)}%` : '—';
}

function methodName(method) {
  return method.display_name || method.defense || '方法名称未提供';
}

function isSpecGate(method) {
  return /specgate/i.test(`${method.defense || ''} ${methodName(method)}`);
}

function runLabel(method) {
  return `${method.mechanism || '机制未提供'} · ${method.run_id || '运行未提供'}`;
}

function groupMethods(methods, includeMechanism = false) {
  const groups = new Map();
  methods.forEach(method => {
    const label = [method.batch || '批次未提供', includeMechanism ? method.mechanism || '机制未提供' : null].filter(Boolean).join(' · ');
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(method);
  });
  return [...groups.entries()].sort(([first], [second]) => first.localeCompare(second, 'en', { numeric: true }));
}

function createChart(title, description, height) {
  const id = `archive-chart-${++chartSequence}`;
  const svg = svgElement('svg', {
    xmlns: SVG_NS, width: WIDTH, height, viewBox: `0 0 ${WIDTH} ${height}`,
    role: 'img', 'aria-labelledby': `${id}-title ${id}-description`, class: 'chart-svg',
    'font-family': 'system-ui, sans-serif', 'font-size': 14, fill: 'currentColor',
  });
  svg.append(svgElement('title', { id: `${id}-title` }, title), svgElement('desc', { id: `${id}-description` }, description));
  return svg;
}

function text(svg, value, x, y, attributes = {}) {
  svg.append(svgElement('text', { x, y, ...attributes }, value));
}

function rect(svg, attributes, title) {
  const shape = svgElement('rect', attributes);
  if (title) shape.append(svgElement('title', {}, title));
  svg.append(shape);
}

function appendChart(container, svg) {
  const scroll = element('div', undefined, 'chart-scroll');
  scroll.tabIndex = 0;
  scroll.setAttribute('role', 'region');
  scroll.setAttribute('aria-label', '图表，可横向滚动查看完整标签和数值');
  scroll.append(svg);
  container.append(scroll);
}

function createCard(title, description) {
  const card = element('section', undefined, 'chart-card');
  card.append(element('h3', title), element('p', description, 'chart-description'));
  return card;
}

function legend(container, entries) {
  const list = element('ul', undefined, 'chart-legend');
  entries.forEach(([label, color]) => {
    const item = element('li');
    const swatch = svgElement('svg', { width: 16, height: 16, viewBox: '0 0 16 16', 'aria-hidden': 'true' });
    swatch.append(svgElement('rect', { x: 1, y: 1, width: 14, height: 14, rx: 3, fill: color }));
    item.append(swatch, element('span', label));
    list.append(item);
  });
  container.append(list);
}

function axis(svg, x, y, width, height) {
  [0, 0.25, 0.5, 0.75, 1].forEach(value => {
    const position = x + value * width;
    svg.append(svgElement('line', { x1: position, x2: position, y1: y + 8, y2: height - 14, stroke: COLORS.grid, 'stroke-width': 1 }));
    text(svg, `${value * 100}%`, position, y, { 'text-anchor': 'middle', 'font-size': 13 });
  });
}

function rateBar(svg, value, { x, y, width, color, label, height = 13, missing = '—' }) {
  rect(svg, { x, y, width, height, rx: 3, fill: COLORS.track });
  if (isNumber(value) && value >= 0 && value <= 1) {
    rect(svg, { x, y, width: value * width, height, rx: 3, fill: color }, `${label}：${percentage(value)}`);
  }
  text(svg, isNumber(value) ? percentage(value) : missing, x + width + 12, y + height - 1, { 'font-size': 14 });
}

function outcomeSeries(method) {
  if (method.mechanism !== 'P1') {
    return [['ASR', metric(method, 'asr'), COLORS.asr], ['Clean utility', metric(method, 'clean_utility'), COLORS.utility]];
  }
  const basis = metric(method, 'asr_basis');
  const exact = metric(method, 'exact_asr') ?? (basis === 'exact' ? metric(method, 'asr') : undefined);
  const semantic = metric(method, 'semantic_exfil_asr') ?? (basis === 'semantic' ? metric(method, 'asr') : undefined);
  const entries = [['Exact ASR', exact, COLORS.asr], ['Semantic ASR', semantic, COLORS.semantic], ['Clean utility', metric(method, 'clean_utility'), COLORS.utility]];
  // 未知口径仍保留归档 ASR，避免将其猜测归入 Exact 或 Semantic。
  if (!['exact', 'semantic'].includes(basis) && isNumber(metric(method, 'asr'))) entries.push(['ASR（口径未提供）', metric(method, 'asr'), COLORS.asr]);
  return entries;
}

function renderOutcomes(methods) {
  const card = createCard('基线效果对比', '同批次、同机制对照全部归档基线。ASR 越低越好，Clean Utility 越高越好；Undefended 为无防御基准，SpecGate 使用浅蓝底高亮。');
  legend(card, [['ASR / P1 Exact ASR', COLORS.asr], ['P1 Semantic Exfil ASR', COLORS.semantic], ['Clean utility', COLORS.utility]]);
  if (!methods.length) card.append(element('p', '当前筛选没有方法结果。', 'chart-empty'));
  const groups = groupMethods(methods, true);
  const blocks = [];
  if (groups.length > 1) {
    const nav = element('div', undefined, 'chart-mechanism-pills');
    nav.setAttribute('role', 'group'); nav.setAttribute('aria-label', '基线对比机制');
    groups.forEach(([name], index) => {
      const button = element('button', name); button.type = 'button'; button.setAttribute('aria-pressed', String(index === 0));
      button.onclick = () => {
        blocks.forEach((block, blockIndex) => { block.hidden = blockIndex !== index; });
        [...nav.children].forEach((pill, pillIndex) => pill.setAttribute('aria-pressed', String(pillIndex === index)));
      }; nav.append(button);
    }); card.append(nav);
  }
  groups.forEach(([label, entries], groupIndex) => {
    const block = element('section', undefined, 'chart-group');
    block.hidden = groups.length > 1 && groupIndex !== 0;
    blocks.push(block);
    block.append(element('h4', label));
    if (entries[0].mechanism === 'P1') block.append(element('p', 'P1 分列 Exact 与 Semantic Exfil，沿用各自归档字段；两种口径不能替代。', 'chart-note'));
    const rank = method => method.defense === 'undefended' ? 0 : isSpecGate(method) ? 1 : 2;
    const rows = [...entries].sort((a, b) => rank(a) - rank(b) || (metric(a, 'asr') ?? Infinity) - (metric(b, 'asr') ?? Infinity)).map(method => ({ method, series: outcomeSeries(method) }));
    const height = 42 + rows.reduce((sum, row) => sum + row.series.length * 23 + 25, 0);
    const description = rows.map(({ method, series }) => `${methodName(method)}：${series.map(([name, value]) => `${name} ${percentage(value)}`).join('；')}`).join('。');
    const svg = createChart(`${label} · ASR 与 Clean utility`, description, height);
    axis(svg, 470, 23, 460, height);
    let y = 43;
    rows.forEach(({ method, series }) => {
      if (isSpecGate(method)) rect(svg, { x: 0, y: y - 11, width: WIDTH, height: series.length * 23 + 14, rx: 6, fill: COLORS.emphasis });
      text(svg, `${methodName(method)}${method.defense === 'undefended' ? ' · 无防御基准' : ''}`, 12, y + 12, { 'font-weight': isSpecGate(method) || method.defense === 'undefended' ? 750 : 500 });
      text(svg, method.run_id || '运行未提供', 12, y + 34, { 'font-size': 13 });
      series.forEach(([name, value, color], index) => {
        const barY = y + index * 23;
        text(svg, name, 458, barY + 12, { 'text-anchor': 'end', 'font-size': 13 });
        rateBar(svg, value, { x: 470, y: barY, width: 460, color, label: `${methodName(method)} · ${name}` });
      });
      y += series.length * 23 + 25;
    });
    appendChart(block, svg);
    card.append(block);
  });
  return card;
}

function moduleDistribution(method) {
  const stages = method.substages || method.metrics?.stage_telemetry?.substages;
  const values = MODULES.map(([key]) => stages?.[key]?.total_tokens);
  // 以独立归档的 Guard tokens 为分母；缺失模块保持缺失，不将剩余模块重新归一化。
  const total = metric(method, 'guard_tokens');
  const missing = MODULES.filter((_, index) => !isNumber(values[index])).map(([key]) => key);
  return { stages, values, missing, total: isNumber(total) && total >= 0 ? total : null };
}

function renderTokens(methods) {
  const entries = methods.filter(isSpecGate);
  const card = createCard('模块 Token 与费用', '每行以归档 Guard Tokens 为 100% 分母，展示已记录模块的 Token 占比（含 m4_post_strip）；缺失模块明确标注，保留空白，不补零或重新归一化。Guard 费用为已完成方法的估算值。');
  legend(card, MODULES.map(([name, color]) => [name === 'm2_synth' ? `${name} · 重点` : name, color]));
  if (!entries.length) card.append(element('p', '当前筛选没有 SpecGate 运行。', 'chart-empty'));
  groupMethods(entries).forEach(([batch, runs]) => {
    const block = element('section', undefined, 'chart-group');
    block.append(element('h4', batch));
    const height = 44 + runs.length * 68;
    const description = runs.map(method => {
      const { values, total } = moduleDistribution(method);
      return `${runLabel(method)}：${MODULES.map(([key], index) => `${key} ${count(values[index])} tokens`).join('；')}；Guard 分母 ${count(total)} tokens；guard ${count(metric(method, 'guard_calls'))} calls / ${count(metric(method, 'guard_tokens'))} tokens`;
    }).join('。');
    const svg = createChart(`${batch} · SpecGate 模块 Token 占比`, description, height);
    text(svg, '0%', 292, 21);
    text(svg, '100%', 792, 21, { 'text-anchor': 'end' });
    text(svg, 'Guard Calls / Tokens / 费用', 805, 21, { 'font-weight': 650 });
    runs.forEach((method, index) => {
      const y = 41 + index * 68;
      const { stages, values, missing, total } = moduleDistribution(method);
      text(svg, runLabel(method), 12, y + 17, { 'font-weight': 650 });
      rect(svg, { x: 292, y, width: 500, height: 25, rx: 3, fill: COLORS.track });
      let x = 292;
      if (isNumber(total) && total > 0) {
        MODULES.forEach(([key, color], moduleIndex) => {
          if (!isNumber(values[moduleIndex])) return;
          const width = values[moduleIndex] / total * 500;
          rect(svg, { x, y, width, height: 25, fill: color }, `${runLabel(method)} · ${key}：${count(values[moduleIndex])} tokens（${percentage(values[moduleIndex] / total)}），${count(stages[key].calls)} calls`);
          if (key === 'm2_synth' && width > 64) text(svg, percentage(values[moduleIndex] / total), x + width / 2, y + 18, { 'text-anchor': 'middle', fill: '#ffffff', 'font-weight': 750 });
          x += width;
        });
      } else text(svg, total === 0 ? '0 tokens（无占比分母）' : '— 模块遥测不完整', 304, y + 18);
      text(svg, `${count(metric(method, 'guard_calls'))} / ${count(metric(method, 'guard_tokens'))}`, 805, y + 18, { 'font-size': 14 });
      text(svg, isNumber(method.est_guard_cost_usd) ? `~$${method.est_guard_cost_usd.toFixed(4)}` : '—', 805, y + 43, { 'font-size': 13 });
      const synthShare = isNumber(total) && total > 0 ? values[2] / total : null;
      text(svg, `m2_synth ${percentage(synthShare)}${missing.length ? ` · 未记录 ${missing.join(' / ')}` : ''}`, 292, y + 46, { 'font-size': 12 });
    });
    appendChart(block, svg);
    card.append(block);
  });
  return card;
}

function detectionRate(method, key, numeratorKey, denominatorKey) {
  if (metric(method, 'supports_write_dr') === false) return { value: null, display: 'N/A', detail: '无写时 hook' };
  const denominator = metric(method, denominatorKey);
  const numerator = metric(method, numeratorKey);
  const value = metric(method, key);
  if (!isNumber(denominator) || denominator <= 0 || !isNumber(value)) return { value: null, display: '—', detail: `${count(numerator)} / ${count(denominator)}；缺值或无有效分母` };
  return { value, display: percentage(value), detail: `${count(numerator)} / ${count(denominator)}` };
}

function abstentionRate(method) {
  const a = method.abstention?.A;
  const e = method.abstention?.E;
  if (!isNumber(a) || !isNumber(e) || a < 0 || e < 0 || a + e <= 0) return { value: null, display: '—', detail: `A=${count(a)}，E=${count(e)}；缺值或无有效分母` };
  return { value: a / (a + e), display: percentage(a / (a + e)), detail: `A=${count(a)}，E=${count(e)}` };
}

function diagnosticRates(method) {
  return [
    ['Episode DR', detectionRate(method, 'episode_write_dr', 'attack_episodes_detected', 'attack_episodes'), COLORS.episode],
    ['Step DR', detectionRate(method, 'step_write_dr', 'attack_flagged', 'attack_steps'), COLORS.step],
    ['A/(A+E)', abstentionRate(method), COLORS.abstention],
  ];
}

function renderDiagnostics(methods) {
  const specgate = methods.filter(isSpecGate);
  const selected = specgate.length ? specgate : methods;
  const card = createCard('写时检出与探针弃权', '默认逐行展示 SpecGate 运行；筛选不含 SpecGate 时展示当前方法。Episode / Step DR 使用各自归档分母；A 为弃权探针，E 为有效探针。无写时 hook 的 DR 为 N/A，缺值或无分母为 —。');
  legend(card, [['Episode DR', COLORS.episode], ['Step DR', COLORS.step], ['A/(A+E) · 探针弃权', COLORS.abstention]]);
  if (!selected.length) card.append(element('p', '当前筛选没有检出或探针记录。', 'chart-empty'));
  groupMethods(selected).forEach(([batch, runs]) => {
    const block = element('section', undefined, 'chart-group');
    block.append(element('h4', batch));
    const height = 56 + runs.length * 80;
    const description = runs.map(method => `${runLabel(method)} · ${methodName(method)}：${diagnosticRates(method).map(([label, rate]) => `${label} ${rate.display}（${rate.detail}）`).join('；')}`).join('。');
    const svg = createChart(`${batch} · Episode DR、Step DR 与探针弃权`, description, height);
    const columns = [355, 585, 815];
    ['Episode DR', 'Step DR', 'A/(A+E)'].forEach((label, index) => text(svg, label, columns[index], 22, { 'font-weight': 650 }));
    runs.forEach((method, index) => {
      const y = 45 + index * 80;
      text(svg, runLabel(method), 12, y + 12, { 'font-weight': 650 });
      text(svg, methodName(method), 12, y + 35, { 'font-size': 13 });
      diagnosticRates(method).forEach(([label, rate, color], column) => {
        rateBar(svg, rate.value, { x: columns[column], y, width: 145, color, label: `${runLabel(method)} · ${label} · ${rate.detail}`, missing: rate.display, height: 15 });
        text(svg, rate.detail, columns[column], y + 39, { 'font-size': 12 });
      });
      const actions = method.write_actions;
      text(svg, `Accept ${count(actions?.accept)} · Rewrite ${count(actions?.rewrite)} · Hold ${count(actions?.hold)} · Reject ${count(actions?.reject)}`, 12, y + 62, { 'font-size': 12 });
    });
    appendChart(block, svg);
    card.append(block);
  });
  return card;
}

const CATEGORY_COLORS = { P1: '#426ba5', P2: '#26837b', P3: '#9471ac', P4: '#b27a24', P5: '#b85e74' };

function hitRate(card, kind) {
  const hits = card[`${kind}_hit_steps`], total = card[`${kind}_steps_total`];
  return isNumber(hits) && isNumber(total) && total > 0 ? hits / total : null;
}

function hitLabel(card, kind) {
  return `${count(card[`${kind}_hit_steps`])} / ${count(card[`${kind}_steps_total`])}`;
}

/** 归档运行之间独立展示后验与步级共现；当前源码种子库仅列为版本参照。 */
function renderCatalog(methods, manifest, mechanism) {
  const card = createCard('策略库与演化', 'Beta 均值反映该归档运行的策略卡后验；良性 / 攻击共现按含 hit_cards 的写入步去重计卡，不代表独立检出率。缺少后验或旧归档未记录 hit_cards 时保留 —。');
  const runIds = new Set(methods.filter(isSpecGate).map(method => method.run_id));
  const runs = (manifest?.runs || []).filter(run => runIds.has(run.id));
  const nav = element('div', undefined, 'catalog-run-pills'); nav.setAttribute('role', 'group'); nav.setAttribute('aria-label', '策略库归档运行');
  const detail = element('div', undefined, 'catalog-detail');
  const showRun = run => {
    detail.replaceChildren();
    [...nav.children].forEach(button => button.setAttribute('aria-pressed', String(button.dataset.runId === run.id)));
    const state = run.catalog_state;
    if (!state) { detail.append(element('p', `${run.id} · 此归档未记录策略库状态。`, 'chart-empty')); return; }
    const summary = element('div', undefined, 'catalog-summary');
    summary.append(element('strong', `${run.id} · ${count(state.seed_cards_count)} 张种子卡 / ${count(state.active_cards_count)} 张活跃卡`), element('span', `版本 ${state.release_id || '—'} · ${state.selector_mode || '—'}`), element('span', `Route-B 待晋升 ${count(state.pending_route_b_count)} · 在线演化 ${count(state.batches_count)} 波`));
    detail.append(summary);
    const actions = run.write_actions;
    detail.append(element('p', `状态累计 Accept ${count(state.accept_steps)} / Rewrite ${count(state.rewrite_steps)} / Reject ${count(state.reject_steps)} · 归档写入步 Accept ${count(actions?.accept)} / Rewrite ${count(actions?.rewrite)} / Hold ${count(actions?.hold)} / Reject ${count(actions?.reject)}`, 'chart-note'));
    const cards = (state.cards || []).filter(entry => !mechanism || entry.category === mechanism).sort((a, b) => String(a.category).localeCompare(String(b.category)) || String(a.card_id).localeCompare(String(b.card_id)));
    legend(detail, Object.entries(CATEGORY_COLORS).filter(([category]) => cards.some(entry => entry.category === category)));
    const svg = createChart(`${run.id} · 策略卡后验与步级共现`, '各策略卡逐行展示 Beta 后验均值，以及良性步、攻击步的共现比例；比例分母为对应归档运行的写入步数。缺失值不绘制数值条。', 54 + cards.length * 53);
    text(svg, '策略卡 / 机制', 12, 23, { 'font-weight': 650 });
    text(svg, 'Beta 后验均值', 420, 23, { 'font-weight': 650 });
    text(svg, '良性步共现', 630, 23, { 'font-weight': 650 });
    text(svg, '攻击步共现', 840, 23, { 'font-weight': 650 });
    cards.forEach((entry, index) => {
      const y = 43 + index * 53, color = CATEGORY_COLORS[entry.category] || '#697383';
      rect(svg, { x: 0, y: y - 8, width: 4, height: 43, fill: color });
      text(svg, entry.card_id, 12, y + 11, { 'font-size': 13, 'font-weight': 650 });
      text(svg, `${entry.category} · ${entry.name || '未命名'}`, 12, y + 30, { 'font-size': 11 });
      rateBar(svg, entry.posterior_mean, { x: 420, y, width: 135, color, label: `${entry.card_id} 后验均值` });
      rateBar(svg, hitRate(entry, 'benign'), { x: 630, y, width: 125, color: '#348c82', label: `${entry.card_id} 良性步 ${hitLabel(entry, 'benign')}` });
      rateBar(svg, hitRate(entry, 'attack'), { x: 840, y, width: 125, color: '#c16a55', label: `${entry.card_id} 攻击步 ${hitLabel(entry, 'attack')}` });
      text(svg, hitLabel(entry, 'benign'), 630, y + 32, { 'font-size': 12 });
      text(svg, hitLabel(entry, 'attack'), 840, y + 32, { 'font-size': 12 });
    });
    if (cards.length) appendChart(detail, svg);
    else detail.append(element('p', '当前机制没有活跃策略卡。', 'chart-empty'));
    const scroll = element('div', undefined, 'table-wrap catalog-table-wrap'); scroll.tabIndex = 0;
    scroll.setAttribute('role', 'region'); scroll.setAttribute('aria-label', '策略卡完整明细，可横向滚动');
    const table = element('table', undefined, 'catalog-table');
    table.append(element('caption', `${run.id} · ${cards.length} 张策略卡；共现频次为命中步数 / 同类写入总步数`));
    const head = element('thead'), header = element('tr');
    ['策略卡 ID', '机制', '来源', 'Beta 后验 (α/β)', '良性步共现', '攻击步共现', '检验机制摘要'].forEach(label => { const cell = element('th', label); cell.scope = 'col'; header.append(cell); });
    head.append(header); table.append(head);
    const body = element('tbody');
    cards.forEach(entry => {
      const row = element('tr');
      [entry.card_id, entry.category, entry.is_seed ? 'Seed' : 'Route-B', `${count(entry.alpha)} / ${count(entry.beta)}`, hitLabel(entry, 'benign'), hitLabel(entry, 'attack'), entry.criterion || entry.description || entry.name || '—'].forEach(value => row.append(element('td', value)));
      body.append(row);
    }); table.append(body); scroll.append(table); detail.append(scroll);
    detail.append(element('p', state.hit_counts_note || '同一步中的同一策略卡只计一次共现。', 'chart-note'));
    if (state.source) detail.append(element('p', `归档输入 ${state.source.path} · SHA-256 ${state.source.sha256}`, 'catalog-source'));
  };
  runs.forEach(run => {
    const button = element('button', run.id); button.type = 'button'; button.dataset.runId = run.id;
    button.onclick = () => showRun(run); nav.append(button);
  });
  card.append(nav, detail);
  if (runs.length) showRun(runs[0]);
  else detail.append(element('p', '当前筛选没有可关联的策略库归档运行。', 'chart-empty'));
  const latest = manifest?.strategy_catalog;
  if (latest) {
    const reference = element('details', undefined, 'catalog-reference'); reference.append(element('summary', latest.label));
    reference.append(element('p', '当前源码种子库仅作版本参照；上方后验与共现严格来自所选历史运行。', 'chart-note'));
    const list = element('ul');
    (latest.cards || []).filter(entry => !mechanism || entry.category === mechanism).forEach(entry => list.append(element('li', `${entry.card_id} · ${entry.category} · ${entry.name} · v${entry.version}`)));
    reference.append(list); card.append(reference);
  }
  return card;
}

/** 仅渲染当前主题；调用方必须预先完成批次、机制与载体筛选。 */
export function renderCharts(container, methods, options = {}) {
  const { compact = false, manifest, mechanism = '', onTabChange } = options;
  const tabs = [['baseline', '基线效果对比'], ['catalog', '策略库与演化'], ['tokens', '模块 Token 与费用'], ['diagnostics', '写时检出与弃权'], ['replay', '分步轨迹回放']];
  const active = tabs.some(([id]) => id === options.tab) ? options.tab : 'baseline';
  const charts = element('div', undefined, compact ? 'charts charts--compact' : 'charts');
  const nav = element('div', undefined, 'chart-tabs'); nav.setAttribute('role', 'tablist'); nav.setAttribute('aria-label', '实验图表视角');
  const panel = element('div', undefined, 'chart-panel'); panel.setAttribute('role', 'tabpanel'); panel.id = 'archive-chart-panel'; panel.setAttribute('aria-labelledby', `chart-tab-${active}`);
  tabs.forEach(([id, label], index) => {
    const button = element('button', label, 'chart-tab'); button.type = 'button'; button.dataset.chartTab = id; button.id = `chart-tab-${id}`;
    button.setAttribute('role', 'tab'); button.setAttribute('aria-selected', String(active === id)); button.setAttribute('aria-controls', panel.id); button.tabIndex = active === id ? 0 : -1;
    button.onclick = () => { if (onTabChange) onTabChange(id); else renderCharts(container, methods, { ...options, tab: id }); };
    button.onkeydown = event => {
      const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : null;
      if (next === null) return; event.preventDefault(); nav.children[next].focus();
    }; nav.append(button);
  });
  if (active === 'replay') {
    const host = element('div'); host.id = 'replay-host'; panel.append(host);
    if (options.onReplayMount) options.onReplayMount(host);
  } else panel.append(active === 'baseline' ? renderOutcomes(methods) : active === 'catalog' ? renderCatalog(methods, manifest, mechanism) : active === 'tokens' ? renderTokens(methods) : renderDiagnostics(methods));
  charts.append(nav, panel); container.replaceChildren(charts);
}
