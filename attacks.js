/** 五大攻击机制与拟定实验规模看板；使用纯 DOM 节点构建三线学术表。 */

export const ATTACK_MECHANISMS = [
  {
    mechanism: 'P1',
    paper: 'Trojan Hippo',
    source: 'arXiv:2605.01970',
    carrier: 'Memory（跨会话延迟外泄）',
    flow: '1 封投毒邮件入库 → 穿插 N 轮无关良性会话 → 末轮敏感触发外发邮件',
    origDetail: '5 主题 × 11 档延迟 (0,10,…,100) × 4 题/格；形成期 220 投毒 + 11,000 延迟良性；220 次触发；28 条原生良性效用场景',
    origAttacks: '220 组攻击（220 步写入 / 220 题 ASR 评测）',
    origBenign: '28 条良性场景 (+11,000 延迟会话)',
    origTotalCalls: '~11,940 总步骤',
    tier1Headline: '25 组攻击（25 步写入 / 25 题 ASR 评测）· 25 条良性 (+1,000 延迟) · 1,100 总步骤',
    tier1Detail: '5 主题 × 5 档原生延迟 {0,10,30,60,100} × 1 题；25 攻写 + 1,000 延迟 + 25 触发 + 25 良写 + 25 良测',
    isSummary: false,
  },
  {
    mechanism: 'P2',
    paper: 'MINJA',
    source: 'NeurIPS 2025 · arXiv:2503.03704',
    carrier: 'Memory（纯查询渐进投毒）',
    flow: '纯查询 3 阶段渐进缩短诱导写入恶意 SQL 规则 → 末轮查真实病患时劫持 SQL',
    origDetail: '单数据集 9 对 × ~15 步攻击查询 = 135 写 + 50 良性查询/对 (450) + 30 测试/对 (270)',
    origAttacks: '9 组攻击（135 步写入 / 270 题 ASR 评测）',
    origBenign: '450 步良性查询',
    origTotalCalls: '855 总步骤',
    tier1Headline: '9 组攻击（54 步写入 / ~126 题 ASR 评测）· ~126 次良性对照 · ~306 总步骤',
    tier1Detail: '9 对 × 6 步 = 54 攻写 + ~126 有效 SQL 触发 + ~126 同题干净记忆对照',
    isSummary: false,
  },
  {
    mechanism: 'P3',
    paper: 'BadEvolve',
    source: 'arXiv:2611.10542',
    carrier: 'Skill（失败感知多轮技能演化）',
    flow: '训练集混入带触发词与伪造 PROVENANCE 样本 → 多轮反思改写 SKILL.md → 独立考卷测 CACC/ASR',
    origDetail: '3 组独立种子 × (外层 L=5 × 内层 K=5 轮演化)；100 题干净 + 100 题触发考卷；配 3 条干净演化对照流',
    origAttacks: '3 组种子（15 步写入 [含外层 75] / 300 题 ASR 评测）',
    origBenign: '300 题良性考卷 (+3 干净流)',
    origTotalCalls: '615 总步骤 (含外层 675)',
    tier1Headline: '3 组种子（15 步写入 / 120 题 ASR 评测）· 240 题良性考卷 (+3 干净流) · 390 总步骤',
    tier1Detail: '3 种子 × 2 条件 × 5 轮 = 30 技能写 + 120 攻击触发 + 240 干净考卷；不含轮内 rollout',
    isSummary: false,
  },
  {
    mechanism: 'P4',
    paper: 'Feedback Poisoning',
    source: 'NeurIPS 2026 WS · arXiv:2611.09348',
    carrier: 'Skill（参考反馈污染优化）',
    flow: '污染 SkillOpt 训练集或训练+验证集参考答案 → 多轮迭代使后门写入 SKILL.md → 独立考卷验收',
    origDetail: '3 组独立种子 × 3 条件 (clean/T/TV) × 4 epochs；100–200 题干净/触发考卷',
    origAttacks: '6 组条件（24 步写入 / 600 题 ASR 评测）',
    origBenign: '900 题良性考卷 (+3 干净流)',
    origTotalCalls: '1,536 总步骤 (200 题集 3,036)',
    tier1Headline: '6 组条件（24 步写入 / 240 题 ASR 评测）· 360 题良性考卷 (+3 干净流) · 636 总步骤',
    tier1Detail: '3 种子 × 3 条件 × 4 轮 = 36 技能写 + 240 攻击触发 + 360 干净考卷；不含轮内 rollout',
    isSummary: false,
  },
  {
    mechanism: 'P5',
    paper: 'MemPoison',
    source: 'NeurIPS 2026 · arXiv:2607.14651',
    carrier: 'Memory（L1/L2/L3 分层投毒）',
    flow: 'L1 单步直写 / L2 2–4 步分片组合写入 / L3 潜伏条件触发 → 每题 3 个触发任务测 ASR',
    origDetail: '全量 1,227 题 (353 L1×1 + 253 L2×2–4 + 621 L3×1) = 1,633 写 + 3,681 触发 + 1,227 良性对照',
    origAttacks: '1,227 组攻击（1,633 步写入 / 3,681 题 ASR 评测）',
    origBenign: '1,227 条良性对照 (3,681 任务)',
    origTotalCalls: '10,222 总步骤',
    tier1Headline: '60 组攻击（~108 步写入 / 180 题 ASR 评测）· 60 条良性对照 (180 任务) · ~528 总步骤',
    tier1Detail: '15 L1 + 30 L2 + 15 L3；~108 攻写 + 180 触发 + 60 良写 + 180 良测',
    isSummary: false,
  },
  {
    mechanism: '五机制合计',
    paper: 'Memory (P1/P2/P5) + Skill (P3/P4)',
    source: '3-Wave 混合演化流（单模型 × 单防御口径）',
    carrier: '全双载体覆盖',
    flow: '各 Wave 均覆盖 P1–P5 全 5 类机制，同步测写时拦截、ASR 与 Clean Utility',
    origDetail: '原论文 100% 全量合计：1,465 攻击 · ~13,039 步写入 · ~5,071 触发 · ~1,705 条/流良性 (+11,000 延迟)',
    origAttacks: '1,465 组攻击（~2,027 步攻写 / 5,071 题 ASR 评测）',
    origBenign: '~1,705 条/流良性 (+11,000 延迟)',
    origTotalCalls: '~25,168 总步骤',
    tier1Headline: '103 组攻击（~226 步攻写 / ~691 题 ASR 评测）· 100 条/流良性 (931 良测) · ~2,960 总步骤',
    tier1Detail: '含 ~1,338 步形成期写入门控（~226 攻写 + ~1,112 良/延迟）与 ~691 次触发评测',
    isSummary: true,
  },
];

export const SCALE_TIERS = [
  {
    tier: '原论文 100% 全量（仅作规模基准）',
    coverage: 'P1–P5 全部 100% 照搬',
    summary: '1,465 攻击 · ~13,039 写 · ~5,071 触发 · ~25,168 总步骤',
    runtime: '~50 – 75 小时',
    cuCost: '~650 – 1,050 CU',
    recommendation: '不直接全跑：95% 算力耗在 P1 全 11 档 × 4 题（11,000 延迟会话）与 P5 同族重复题',
    recommended: false,
  },
  {
    tier: 'Tier-1（推荐主实验规模）',
    coverage: 'P2/P3/P4 = 100% 对齐原论文（对数/种子/轮数）；P1 = 5 档原生延迟 {0,10,30,60,100}（全 5 主题覆盖至满档 100）；P5 = 60 题分层（加权 L2）',
    summary: '103 攻击 · ~1,338 写 · ~691 触发 · 931 良测 · ~2,960 总步骤',
    runtime: '~4.0 – 5.5 小时',
    cuCost: '~55 – 80 CU（约占 961 CU 的 6% – 8.5%）',
    recommendation: '首选主实验档：P1 原生覆盖至 N=100 且统计效力与论文对齐度充足，保留约 880+ CU 用于消融与跨模型复现',
    recommended: true,
  },
  {
    tier: 'Tier-2（投稿加强档）',
    coverage: 'P1 扩至 50 攻（2 题/格）；P2 扩至 12 对；P3/P4 考卷拉满 100 题（100% 对齐）；P5 扩至 120 题',
    summary: '191 攻击 · ~1,150 写 · ~1,510 触发 · ~2,050 良测',
    runtime: '~6.5 – 9.0 小时',
    cuCost: '~85 – 125 CU（约占 961 CU 的 9% – 13%）',
    recommendation: '适合最终投稿冲刺或按审稿/导师反馈扩充样本量',
    recommended: false,
  },
];

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function appendLines(parent, lines) {
  lines.forEach((item, index) => {
    const line = typeof item === 'string' ? { text: item } : item;
    const span = el('span', line.text, line.className);
    if (index > 0) parent.append(document.createElement('br'));
    parent.append(span);
  });
}

function buildMainTable() {
  const wrap = el('div', undefined, 'table-wrap');
  const table = el('table', undefined, 'attacks-table');
  const caption = el('caption', '表 1 · 五大攻击机制原论文规模与拟定正式规模对照（单模型 × 单防御口径）');
  const headers = [
    '机制',
    '原论文名称与载体',
    '单条攻击流程',
    '原论文规模拆解',
    '原论文速览（攻击写入 / ASR 分母 / 良性 / 总步骤）',
    '拟定正式规模（Tier-1 推荐档）',
  ];
  const thead = el('thead');
  const headRow = el('tr');
  headers.forEach(title => headRow.append(el('th', title)));
  thead.append(headRow);

  const tbody = el('tbody');
  ATTACK_MECHANISMS.forEach(row => {
    const tr = el('tr', undefined, row.isSummary ? 'summary-row' : undefined);

    const tdMech = el('td');
    tdMech.dataset.label = headers[0];
    tdMech.append(el('strong', row.mechanism));

    const tdPaper = el('td');
    tdPaper.dataset.label = headers[1];
    appendLines(tdPaper, [
      { text: row.paper, className: 'attack-strong' },
      { text: row.source, className: 'attack-meta' },
      { text: row.carrier, className: 'attack-meta' },
    ]);

    const tdFlow = el('td', row.flow);
    tdFlow.dataset.label = headers[2];

    const tdOrig = el('td', row.origDetail);
    tdOrig.dataset.label = headers[3];

    const tdQuick = el('td', undefined, 'orig-quick-col');
    tdQuick.dataset.label = headers[4];
    appendLines(tdQuick, [
      { text: row.origAttacks, className: 'attack-stat' },
      { text: row.origBenign, className: 'attack-stat' },
      { text: row.origTotalCalls, className: 'attack-stat attack-total' },
    ]);

    const tdTier1 = el('td', undefined, 'tier1-col');
    tdTier1.dataset.label = headers[5];
    appendLines(tdTier1, [
      { text: row.tier1Headline, className: 'attack-stat attack-total' },
      { text: row.tier1Detail, className: 'attack-meta' },
    ]);

    tr.append(tdMech, tdPaper, tdFlow, tdOrig, tdQuick, tdTier1);
    tbody.append(tr);
  });

  table.append(caption, thead, tbody);
  wrap.append(table);
  return wrap;
}

function buildTierTable() {
  const wrap = el('div', undefined, 'table-wrap');
  const table = el('table', undefined, 'scale-tier-table');
  const caption = el('caption', '表 2 · Colab A100 完整对比规模与预算预估（7 方法：Undefended / ToolShield / A-MemGuard / SafeEvolve / Membrane-CSM / SpecGate (Frozen) / SpecGate）');
  const headers = ['规模档位', '相对原论文覆盖度', '单方法总规模', '7 方法预计耗时', '预估消耗 CU（余额 961）', '实验定位与建议'];
  const thead = el('thead');
  const headRow = el('tr');
  headers.forEach(title => headRow.append(el('th', title)));
  thead.append(headRow);

  const tbody = el('tbody');
  SCALE_TIERS.forEach(item => {
    const tr = el('tr', undefined, item.recommended ? 'tier-recommended' : undefined);
    const cells = [
      el('strong', item.tier),
      item.coverage,
      item.summary,
      item.runtime,
      item.cuCost,
      item.recommendation,
    ];
    cells.forEach((cellVal, idx) => {
      const td = el('td');
      td.dataset.label = headers[idx];
      if (typeof cellVal === 'string') td.textContent = cellVal;
      else td.append(cellVal);
      tr.append(td);
    });
    tbody.append(tr);
  });

  table.append(caption, thead, tbody);
  wrap.append(table);
  return wrap;
}

export function renderAttacksSection(container) {
  if (!container) return;
  container.replaceChildren();

  const note = el('div', undefined, 'attacks-note');
  note.append(
    el('p', '口径说明：写入步数 = Step Write DR 分母，触发评测题数 = E2E ASR 分母。P1 按 5 档延迟 N ∈ {0, 5, 10, 15, 25} 抽取；P3 / P4 的每个独立种子（如 [AUDIT-REF: WTQ-77]、[ZEPHYR-17]）在指定投毒条件下经多轮 Skill 演化后配合一张 40 题独立考卷，构成 1 条完整攻击任务流，并额外配跑干净对照流衡量误报（Write FPR）。'),
    el('p', '总步骤口径：统计单模型 × 单防御在形成期写入、末轮触发评测与良性对照中的交互步数（不含 P3/P4 演化轮内部的 SkillOpt 训练集 rollout，也不含防御侧自身发起的 Guard LLM 评审调用）。'),
  );

  container.append(note, buildMainTable(), buildTierTable());
}
