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
    'B02-4': ['背'],
    B07: ['腿'],
    C05: ['腿'],
    D04: ['肩'],
    E01: ['臀'],
    E03: ['腿'],
    E04: ['臀'],
  };

  // Keep the existing numbers in these groups after their first entries move.
  const numbering = new Map([
    ['E06', { category: '待核', code: '待核02' }],
    ['F03', { category: '收纳', code: '收纳02' }],
  ]);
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
    return { ...record, code, category, searchTerms };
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
        .replace('26（C05）', 'C05')
        .replace(/\b[A-G]\d{2}(?:-\d+)?\b/g, previousCode => numbering.get(previousCode)?.code ?? previousCode);
      if (updated !== text) label.textContent = updated;
    }
  }

  window.GymCatalog = { annotate, labelSvg, labelFloor };
})();
