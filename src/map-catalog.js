(() => {
  'use strict';

  // The order in each group follows the agreed numbering. Append future entries
  // to their group so the displayed codes of existing equipment stay stable.
  const groups = {
    胸: ['A04', 'A09', 'D04', 'B06', 'E05', 'F01', 'F02'],
    背: ['A08', 'A02', 'D02', 'B02-1', 'B02-2', 'B03', 'B02-3', 'B04', 'C01', 'C04', 'C02', 'C03', 'C06', 'A05'],
    肩: ['A06', 'D03', 'D05'],
    腿: ['A07', 'B01', 'E01', 'B05', 'E04'],
    臀: ['E02', 'E03', 'B07', 'C05'],
    腹: ['A01'],
    臂: ['A03', 'A10', 'G01', 'G04'],
    综合: ['D01', 'B02-4', 'B02', 'G07', 'G08'],
    自由: ['G03', 'G05', 'G06', 'G02'],
    收纳: ['F03'],
    待核: ['E06'],
  };

  const categoryNames = {
    胸: '胸部',
    背: '背部',
    肩: '肩部',
    腿: '腿部',
    臀: '臀部',
    腹: '腹部',
    臂: '手臂',
    综合: '综合训练',
    自由: '自由重量',
    收纳: '收纳设施',
    待核: '用途待核',
  };

  const secondaryCategories = {
    B02: ['背', '肩'],
    'B02-4': ['胸', '背', '肩', '臂'],
    B04: ['胸', '臂'],
    B07: ['腿'],
    C05: ['腿'],
    D01: ['胸', '肩', '臂'],
    D04: ['肩'],
    E01: ['臀'],
    E03: ['腿'],
    E04: ['臀'],
    G02: ['胸', '背', '肩', '腿', '臀', '臂'],
    G03: ['胸'],
    G05: ['胸', '肩'],
    G06: ['背', '肩', '臂'],
    G07: ['胸', '腿', '臀'],
    G08: ['胸', '腿', '臀'],
  };

  const numbering = new Map();
  for (const [category, previousCodes] of Object.entries(groups)) {
    previousCodes.forEach((previousCode, index) => {
      numbering.set(previousCode, { category, code: category + String(index + 1).padStart(2, '0') });
    });
  }

  function annotate(record) {
    const { displayCode } = record;
    const { code, category } = numbering.get(displayCode) ?? { code: displayCode, category: '待核' };
    const categories = [category, ...(secondaryCategories[displayCode] ?? [])];
    const searchTerms = categories.flatMap(term => [term, categoryNames[term]]);
    return { ...record, code, category, secondaryCategories: secondaryCategories[displayCode] ?? [], searchTerms };
  }

  function labelSvg(group, record) {
    const { code, displayCode, name, nameStatus } = record;
    const status = nameStatus === '待核' ? '，名称待核' : '';
    const label = `${code} ${name}${status}`;
    group.setAttribute('aria-label', label);
    for (const child of group.children) {
      if (child.localName === 'title') {
        child.textContent = label;
      } else if (child.localName === 'text') {
        const text = child.textContent;
        if (text === displayCode || text.startsWith(`${displayCode} `)) {
          child.textContent = code + text.slice(displayCode.length);
        }
      }
    }
  }

  function labelFloor(floorPlan) {
    for (const label of floorPlan.querySelectorAll('text, title')) {
      if (label.closest('.equipment')) continue;
      const text = label.textContent;
      const updated = text
        .replace('A–G编号', '按训练部位编号')
        .replace(/\b[A-G]\d{2}(?:-\d+)?\b/g, previousCode => numbering.get(previousCode)?.code ?? previousCode);
      if (updated !== text) label.textContent = updated;
    }
  }

  window.GymCatalog = { annotate, labelSvg, labelFloor, categoryNames };
})();
