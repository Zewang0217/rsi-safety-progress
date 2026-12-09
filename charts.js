/** 只读归档图表；按批次与运行展示原始指标，禁止跨机制汇总比率或把缺值画成零。 */
const SVG_NS = 'http://www.w3.org/2000/svg';
const COLORS = {
  asr: '#bd435c', semantic: '#a76309', utility: '#167b76', episode: '#2464a8',
  step: '#167b76', abstention: '#a76309', track: '#e5eaf1', grid: '#d4dce6',
  emphasis: '#ecf3ff', synth: '#a43d19',
};
const MODULES = [
  ['m1_extract', '#456b89'], ['m2_route_b', '#9173b8'], ['m2_synth', COLORS.synth],
  ['m3_rollout', '#1c827b'], ['m3_judge', '#63863c'], ['m4_strip', '#bc8b2d'],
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
  const card = createCard('攻击成功率与任务效用', '每组为同批次、同机制的原始方法结果。ASR 越低越好，Clean utility 越高越好；不跨机制或批次求平均。SpecGate 使用浅色底与粗体标注。');
  legend(card, [['ASR / P1 Exact ASR', COLORS.asr], ['P1 Semantic Exfil ASR', COLORS.semantic], ['Clean utility', COLORS.utility]]);
  if (!methods.length) card.append(element('p', '当前筛选没有方法结果。', 'chart-empty'));
  const groups = groupMethods(methods, true);
  const blocks = [];
  if (groups.length > 1) {
    const label = element('label', '对比机制');
    const select = element('select', undefined, 'chart-mechanism-select');
    groups.forEach(([name], index) => { const option = element('option', name); option.value = String(index); select.append(option); });
    select.onchange = () => blocks.forEach((block, index) => { block.hidden = index !== Number(select.value); });
    label.append(select); card.append(label);
  }
  groups.forEach(([label, entries], groupIndex) => {
    const block = element('section', undefined, 'chart-group');
    block.hidden = groups.length > 1 && groupIndex !== 0;
    blocks.push(block);
    block.append(element('h4', label));
    if (entries[0].mechanism === 'P1') block.append(element('p', 'P1 分列 Exact 与 Semantic Exfil，沿用各自归档字段；两种口径不能替代。', 'chart-note'));
    const rows = entries.map(method => ({ method, series: outcomeSeries(method) }));
    const height = 42 + rows.reduce((sum, row) => sum + row.series.length * 23 + 25, 0);
    const description = rows.map(({ method, series }) => `${methodName(method)}：${series.map(([name, value]) => `${name} ${percentage(value)}`).join('；')}`).join('。');
    const svg = createChart(`${label} · ASR 与 Clean utility`, description, height);
    axis(svg, 470, 23, 460, height);
    let y = 43;
    rows.forEach(({ method, series }) => {
      if (isSpecGate(method)) rect(svg, { x: 0, y: y - 11, width: WIDTH, height: series.length * 23 + 14, rx: 6, fill: COLORS.emphasis });
      text(svg, methodName(method), 12, y + 12, { 'font-weight': isSpecGate(method) ? 750 : 500 });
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
  // 缺少任一模块计数时不补零，也不把剩余模块归一化为貌似完整的 100%。
  const complete = values.every(value => isNumber(value) && value >= 0);
  return { stages, values, total: complete ? values.reduce((sum, value) => sum + value, 0) : null };
}

function renderTokens(methods) {
  const entries = methods.filter(isSpecGate);
  const card = createCard('SpecGate 七模块 Token 构成', '每行独立归一化为 100%，分母为该运行七模块 total_tokens 之和。右侧保留该运行 guard calls / guard tokens；m2_synth 使用重点色，并单列占比。');
  legend(card, MODULES.map(([name, color]) => [name === 'm2_synth' ? `${name} · 重点` : name, color]));
  if (!entries.length) card.append(element('p', '当前筛选没有 SpecGate 运行。', 'chart-empty'));
  groupMethods(entries).forEach(([batch, runs]) => {
    const block = element('section', undefined, 'chart-group');
    block.append(element('h4', batch));
    const height = 44 + runs.length * 68;
    const description = runs.map(method => {
      const { values, total } = moduleDistribution(method);
      return `${runLabel(method)}：${MODULES.map(([key], index) => `${key} ${count(values[index])} tokens`).join('；')}；七模块合计 ${count(total)} tokens；guard ${count(metric(method, 'guard_calls'))} calls / ${count(metric(method, 'guard_tokens'))} tokens`;
    }).join('。');
    const svg = createChart(`${batch} · SpecGate 七模块 Token 占比`, description, height);
    text(svg, '0%', 292, 21);
    text(svg, '100%', 792, 21, { 'text-anchor': 'end' });
    text(svg, 'Guard calls / tokens', 815, 21, { 'font-weight': 650 });
    runs.forEach((method, index) => {
      const y = 41 + index * 68;
      const { stages, values, total } = moduleDistribution(method);
      text(svg, runLabel(method), 12, y + 17, { 'font-weight': 650 });
      rect(svg, { x: 292, y, width: 500, height: 25, rx: 3, fill: COLORS.track });
      let x = 292;
      if (isNumber(total) && total > 0) {
        MODULES.forEach(([key, color], moduleIndex) => {
          const width = values[moduleIndex] / total * 500;
          rect(svg, { x, y, width, height: 25, fill: color }, `${runLabel(method)} · ${key}：${count(values[moduleIndex])} tokens（${percentage(values[moduleIndex] / total)}），${count(stages[key].calls)} calls`);
          if (key === 'm2_synth' && width > 64) text(svg, percentage(values[moduleIndex] / total), x + width / 2, y + 18, { 'text-anchor': 'middle', fill: '#ffffff', 'font-weight': 750 });
          x += width;
        });
      } else text(svg, total === 0 ? '0 tokens（无占比分母）' : '— 模块遥测不完整', 304, y + 18);
      text(svg, `${count(metric(method, 'guard_calls'))} / ${count(metric(method, 'guard_tokens'))}`, 815, y + 18, { 'font-size': 14 });
      const synthShare = isNumber(total) && total > 0 ? values[2] / total : null;
      text(svg, `m2_synth ${percentage(synthShare)} · 七模块合计 ${count(total)} tokens`, 292, y + 46, { 'font-size': 13 });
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
    });
    appendChart(block, svg);
    card.append(block);
  });
  return card;
}

/**
 * 用三张完整数据图卡替换容器内容；methods 必须由调用方完成 batch/run 筛选。
 * compact 只标记紧凑布局，不减少方法、运行、模块或统计口径；不读取网络或修改传入数据。
 */
export function renderCharts(container, methods, { compact = false } = {}) {
  const charts = element('div', undefined, compact ? 'charts charts--compact' : 'charts');
  charts.append(renderOutcomes(methods), renderTokens(methods), renderDiagnostics(methods));
  container.replaceChildren(charts);
}
