const SVG_NS = 'http://www.w3.org/2000/svg';

export const VISUALIZER_TYPES = {
  MULTIPLE_BAR: 'multiple_bar',
  EQUAL_GROUPS: 'equal_groups',
  PART_WHOLE: 'part_whole',
  COMPARE_BAR: 'compare_bar',
  TWO_STEP_BRIDGE: 'two_step_bridge'
};

const PALETTE = {
  bg: '#FBF9F4',
  surface: '#FFFFFF',
  ink: '#1F2A37',
  muted: '#5A6778',
  teal: '#1F6E8C',
  tealSoft: '#E3F1F5',
  amber: '#C47A00',
  amberSoft: '#FFF3DA',
  amberText: '#8A5300',
  green: '#2E7D5B',
  greenSoft: '#E4F3EC',
  coral: '#C2594B',
  coralSoft: '#FDECE9',
  border: '#D7CFC2'
};

const registry = new Map();

export function createSvgElement(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value !== undefined && value !== null) {
      el.setAttribute(key, String(value));
    }
  }
  return el;
}

function createCanvasSvg(ariaLabel = '数量关系示意图') {
  const svg = createSvgElement('svg', {
    viewBox: '0 0 420 148',
    width: '420',
    height: '148',
    preserveAspectRatio: 'xMidYMid meet',
    role: 'img',
    'aria-label': ariaLabel,
    class: 'sketch-svg'
  });

  svg.appendChild(
    createSvgElement('rect', {
      x: 2,
      y: 2,
      width: 416,
      height: 144,
      rx: 14,
      fill: PALETTE.bg,
      stroke: PALETTE.border,
      'stroke-width': 1.5
    })
  );
  return svg;
}

function addText(parent, x, y, text, attrs = {}) {
  const node = createSvgElement('text', {
    x,
    y,
    'font-family': 'system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif',
    'font-size': 13,
    fill: PALETTE.ink,
    'text-anchor': 'middle',
    'dominant-baseline': 'middle',
    ...attrs
  });
  node.textContent = String(text ?? '');
  parent.appendChild(node);
  return node;
}

function maskNumbersInLabel(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/[（(][^）)]*=\s*\d+[^）)]*[）)]/g, '')
    .replace(/[（(]\s*\d+\s*([^）)\d]+)[）)]/g, '（■$1）')
    .replace(/(\d+)(?!\s*(?:份|倍数|步))/g, '■')
    .replace(/■\s*\+\s*■/g, '总和')
    .replace(/■\s*[−-]\s*■/g, '差')
    .replace(/\s+/g, ' ')
    .trim();
}

function maybeMask(text, masked) {
  return masked ? maskNumbersInLabel(text) : String(text ?? '');
}

function renderMultipleBar(spec = {}, options = {}) {
  const masked = Boolean(options.masked);
  const svg = createCanvasSvg('倍数关系线段图');

  const baseLabel = spec.baseLabel || '1倍数';
  const baseValueRaw = spec.baseValue || '?';
  const targetLabel = spec.targetLabel || '几倍数';
  const targetValueRaw = spec.targetValue || '?';
  const multiple = Math.max(2, Math.min(6, Number(spec.multiple) || 3));

  const baseIsUnknown = String(baseValueRaw).includes('?');
  const targetIsUnknown = String(targetValueRaw).includes('?');

  const baseValue = baseIsUnknown ? baseValueRaw : maybeMask(baseValueRaw, masked);
  const targetValue = targetIsUnknown ? targetValueRaw : maybeMask(targetValueRaw, masked);

  const extraLabelRaw = typeof spec.extraLabel === 'string' ? spec.extraLabel.trim() : '';
  const hasExtra = Boolean(extraLabelRaw);
  const extraLabel = hasExtra ? maybeMask(extraLabelRaw, masked) : '';
  const extraW = hasExtra ? 56 : 0;
  const extraGap = hasExtra ? 6 : 0;

  const labelRightX = 68;
  const barStartX = 78;
  const maxBarWidth = 318 - extraW - extraGap;
  const gap = 4;
  const unitW = Math.floor((maxBarWidth - (multiple - 1) * gap) / multiple);
  const totalTargetW = multiple * unitW + (multiple - 1) * gap;

  // Row 1: 1倍数 (base)
  addText(svg, labelRightX, 38, baseLabel, {
    'text-anchor': 'end',
    'font-size': 13,
    'font-weight': 700,
    fill: PALETTE.ink
  });

  svg.appendChild(
    createSvgElement('rect', {
      x: barStartX,
      y: 22,
      width: unitW,
      height: 32,
      rx: 8,
      fill: baseIsUnknown ? PALETTE.amberSoft : PALETTE.greenSoft,
      stroke: baseIsUnknown ? PALETTE.amber : PALETTE.green,
      'stroke-width': 2,
      'stroke-dasharray': baseIsUnknown ? '5 3' : null
    })
  );
  addText(svg, barStartX + unitW / 2, 38, baseValue, {
    'font-size': 12.5,
    'font-weight': 800,
    fill: baseIsUnknown ? PALETTE.amberText : PALETTE.green
  });
  addText(svg, barStartX + unitW + 10, 38, '1份（基准）', {
    'text-anchor': 'start',
    'font-size': 11.5,
    'font-weight': 600,
    fill: PALETTE.muted
  });

  // Alignment dashed guide between 1st unit and target bar
  svg.appendChild(
    createSvgElement('line', {
      x1: barStartX + unitW,
      y1: 54,
      x2: barStartX + unitW,
      y2: 64,
      stroke: PALETTE.muted,
      'stroke-width': 1.5,
      'stroke-dasharray': '3 2'
    })
  );

  // Row 2: 几倍数 (target)
  addText(svg, labelRightX, 80, targetLabel, {
    'text-anchor': 'end',
    'font-size': 13,
    'font-weight': 700,
    fill: PALETTE.ink
  });

  for (let i = 0; i < multiple; i += 1) {
    const x = barStartX + i * (unitW + gap);
    svg.appendChild(
      createSvgElement('rect', {
        x,
        y: 64,
        width: unitW,
        height: 32,
        rx: 8,
        fill: targetIsUnknown ? PALETTE.amberSoft : PALETTE.tealSoft,
        stroke: targetIsUnknown ? PALETTE.amber : PALETTE.teal,
        'stroke-width': 2,
        'stroke-dasharray': targetIsUnknown ? '5 3' : null
      })
    );
    addText(svg, x + unitW / 2, 80, '1份', {
      'font-size': 11.5,
      'font-weight': 700,
      fill: targetIsUnknown ? PALETTE.amberText : PALETTE.teal
    });
  }

  // Optional extra segment (+多几 / −少几)
  if (hasExtra) {
    const extraX = barStartX + totalTargetW + extraGap;
    svg.appendChild(
      createSvgElement('rect', {
        x: extraX,
        y: 64,
        width: extraW,
        height: 32,
        rx: 8,
        fill: PALETTE.coralSoft,
        stroke: PALETTE.coral,
        'stroke-width': 2,
        'stroke-dasharray': '5 3'
      })
    );
    addText(svg, extraX + extraW / 2, 80, extraLabel, {
      'font-size': 11.5,
      'font-weight': 800,
      fill: PALETTE.coral
    });
  }

  // Bottom brace for integer multiple portion
  const braceRight = barStartX + totalTargetW;
  svg.appendChild(
    createSvgElement('path', {
      d: `M ${barStartX + 2} 100 L ${barStartX + 2} 108 L ${braceRight - 2} 108 L ${braceRight - 2} 100`,
      fill: 'none',
      stroke: PALETTE.amber,
      'stroke-width': 2.2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round'
    })
  );

  const braceLabel = hasExtra
    ? (masked ? `整 ▲ 份 · 再${spec.extraSign === '−' ? '减' : '加'}零头` : `整 ${multiple} 份 · 再${spec.extraSign === '−' ? '减去' : '加上'}${extraLabel}`)
    : (masked ? `共 ▲ 份 · ${targetValue}` : `共 ${multiple} 份 · ${targetValue}`);
  addText(svg, barStartX + totalTargetW / 2, 118, braceLabel, {
    'font-size': 11.5,
    'font-weight': 800,
    fill: PALETTE.amberText
  });

  const caption = masked
    ? (hasExtra ? '先求整倍份数（中间量），再加减多出或少了的数' : (targetIsUnknown ? '已知1份求几份（先想用乘还是除）' : '已知几份求1份（先想用乘还是除）'))
    : (spec.caption || (targetIsUnknown ? '已知1份求几份用乘法' : '已知几份求1份用除法'));

  addText(svg, 210, 134, caption, {
    'font-size': 11.5,
    'font-weight': 600,
    fill: PALETTE.muted
  });

  return svg;
}

function renderCompareBar(spec = {}, options = {}) {
  const masked = Boolean(options.masked);
  const svg = createCanvasSvg('比多少比较线段图');

  const largeLabel = spec.largeLabel || spec.firstLabel || '较大数';
  const smallLabel = spec.smallLabel || spec.secondLabel || '较小数';
  const largeValueRaw = spec.largeValue || (spec.ask === 'large' ? '?' : '');
  const smallValueRaw = spec.smallValue || (spec.ask === 'small' ? '?' : '');
  const diffRaw = spec.diffLabel || '相差数';

  const largeIsUnknown = spec.ask === 'large' || String(largeValueRaw).includes('?');
  const smallIsUnknown = spec.ask === 'small' || String(smallValueRaw).includes('?');

  const largeValue = largeIsUnknown ? (largeValueRaw || '?') : maybeMask(largeValueRaw, masked);
  const smallValue = smallIsUnknown ? (smallValueRaw || '?') : maybeMask(smallValueRaw, masked);
  const diffLabel = maybeMask(diffRaw, masked);

  const labelRightX = 68;
  const barX = 78;
  const largeW = 316;
  const smallW = 204;
  const diffX = barX + smallW + 4;
  const diffW = largeW - smallW - 4;

  // Large bar (top)
  addText(svg, labelRightX, 42, largeLabel, {
    'text-anchor': 'end',
    'font-size': 13,
    'font-weight': 700,
    fill: PALETTE.ink
  });
  svg.appendChild(
    createSvgElement('rect', {
      x: barX,
      y: 26,
      width: largeW,
      height: 32,
      rx: 8,
      fill: largeIsUnknown ? PALETTE.amberSoft : PALETTE.tealSoft,
      stroke: largeIsUnknown ? PALETTE.amber : PALETTE.teal,
      'stroke-width': 2,
      'stroke-dasharray': largeIsUnknown ? '6 3' : null
    })
  );
  if (largeValue) {
    addText(svg, barX + largeW / 2, 42, largeValue, {
      'font-size': 13.5,
      'font-weight': 800,
      fill: largeIsUnknown ? PALETTE.amberText : PALETTE.teal
    });
  }

  // Vertical dotted guide showing where small bar ends
  svg.appendChild(
    createSvgElement('line', {
      x1: barX + smallW,
      y1: 58,
      x2: barX + smallW,
      y2: 72,
      stroke: PALETTE.muted,
      'stroke-width': 1.5,
      'stroke-dasharray': '3 2'
    })
  );

  // Small bar (bottom)
  addText(svg, labelRightX, 88, smallLabel, {
    'text-anchor': 'end',
    'font-size': 13,
    'font-weight': 700,
    fill: PALETTE.ink
  });
  svg.appendChild(
    createSvgElement('rect', {
      x: barX,
      y: 72,
      width: smallW,
      height: 32,
      rx: 8,
      fill: smallIsUnknown ? PALETTE.amberSoft : PALETTE.greenSoft,
      stroke: smallIsUnknown ? PALETTE.amber : PALETTE.green,
      'stroke-width': 2,
      'stroke-dasharray': smallIsUnknown ? '6 3' : null
    })
  );
  if (smallValue) {
    addText(svg, barX + smallW / 2, 88, smallValue, {
      'font-size': 13.5,
      'font-weight': 800,
      fill: smallIsUnknown ? PALETTE.amberText : PALETTE.green
    });
  }

  // Diff segment (dashed coral)
  svg.appendChild(
    createSvgElement('rect', {
      x: diffX,
      y: 72,
      width: diffW,
      height: 32,
      rx: 8,
      fill: PALETTE.coralSoft,
      stroke: PALETTE.coral,
      'stroke-width': 2,
      'stroke-dasharray': '5 3'
    })
  );
  addText(svg, diffX + diffW / 2, 88, diffLabel, {
    'font-size': 12.5,
    'font-weight': 800,
    fill: PALETTE.coral
  });

  // Caption
  const caption = masked
    ? (largeIsUnknown ? `求更长的「${largeLabel}」（较短 + 相差）` : `求更短的「${smallLabel}」（较长 − 相差）`)
    : (spec.caption || `${largeLabel}比${smallLabel}${diffRaw}`);
  addText(svg, 210, 128, caption, {
    'font-size': 12,
    'font-weight': 600,
    fill: PALETTE.muted
  });

  return svg;
}

function renderEqualGroups(spec = {}, options = {}) {
  const masked = Boolean(options.masked);
  const svg = createCanvasSvg('每份数与份数示意图');
  const groups = Math.max(2, Math.min(8, Number(spec.groups) || 4));
  const groupsUnknown = Boolean(spec.groupsUnknown);
  const perGroupUnknown = String(spec.perGroup ?? '').includes('?');
  const perGroupNum = Number(spec.perGroup) || 6;
  const unit = spec.unit || '个';
  const boxText = perGroupUnknown
    ? `?${unit}`
    : (masked ? `▲${unit}` : `${perGroupNum}${unit}`);

  const hasBridge = Boolean(spec.bridgeLabel);
  const bracketRaw = hasBridge
    ? spec.bridgeLabel
    : (spec.totalLabel || `${spec.itemLabel || `每份${perGroupNum}${unit}`} × ${groups} 份`);
  const bracketText = hasBridge
    ? `桥梁：${maybeMask(bracketRaw, masked)}`
    : maybeMask(bracketRaw, masked);

  const bottomNote = masked
    ? (spec.step2Note ? '先算出中间桥梁量，再算第二步' : '先找每份数、份数和总数')
    : (spec.step2Note || spec.caption || (hasBridge ? `${groups} 份一共多少${unit}？` : '先理清每份、份数与总数关系'));

  const displayCount = groupsUnknown ? 4 : Math.min(groups, 5);
  const showEllipsis = groupsUnknown || groups > 5;
  const slotWidth = showEllipsis ? 58 : Math.min(76, Math.floor(340 / displayCount) - 8);
  const gap = 10;
  const totalItemsWidth =
    displayCount * slotWidth + (displayCount - 1) * gap + (showEllipsis ? 36 : 0);
  const startX = (420 - totalItemsWidth) / 2;

  for (let i = 0; i < displayCount; i += 1) {
    const isLast = i === displayCount - 1;
    const isAfterEllipsis = showEllipsis && isLast;
    const x = startX + i * (slotWidth + gap) + (isAfterEllipsis ? 36 : 0);
    const isDashedAmber = perGroupUnknown || (groupsUnknown && isLast);
    const labelText = groupsUnknown && isLast ? '?份' : boxText;

    svg.appendChild(
      createSvgElement('rect', {
        x,
        y: 22,
        width: slotWidth,
        height: 46,
        rx: 10,
        fill: isDashedAmber ? PALETTE.amberSoft : PALETTE.tealSoft,
        stroke: isDashedAmber ? PALETTE.amber : PALETTE.teal,
        'stroke-width': 2,
        'stroke-dasharray': isDashedAmber ? '5 3' : null
      })
    );
    addText(svg, x + slotWidth / 2, 45, labelText, {
      'font-weight': 800,
      fill: isDashedAmber ? PALETTE.amberText : PALETTE.teal,
      'font-size': 13.5
    });

    if (showEllipsis && i === displayCount - 2) {
      addText(svg, x + slotWidth + gap / 2 + 18, 45, '……', {
        fill: PALETTE.muted,
        'font-weight': 700,
        'font-size': 15
      });
    }
  }

  // Bottom bracket line for bridge / total
  const left = startX + 4;
  const right = startX + totalItemsWidth - 4;
  const bracketPath = `M ${left} 74 L ${left} 84 L ${right} 84 L ${right} 74`;
  svg.appendChild(
    createSvgElement('path', {
      d: bracketPath,
      fill: 'none',
      stroke: PALETTE.amber,
      'stroke-width': 2.5,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round'
    })
  );

  // Highlight label under bracket
  addText(svg, 210, 102, bracketText, {
    'font-size': 12.5,
    'font-weight': 800,
    fill: PALETTE.amberText
  });

  addText(svg, 210, 128, bottomNote, {
    'font-size': 12,
    'font-weight': 600,
    fill: PALETTE.muted
  });

  return svg;
}

function renderPartWhole(spec = {}) {
  const svg = createCanvasSvg('部分与整体线段图');
  const wholeLabel = spec.wholeLabel || '总数';
  const parts = Array.isArray(spec.parts) && spec.parts.length >= 2
    ? spec.parts
    : ['部分一', '部分二'];

  const barX = 46;
  const barW = 328;
  const leftW = 148;
  const rightW = barW - leftW - 6;

  addText(svg, 210, 26, `整体：${wholeLabel}`, {
    'font-size': 13,
    'font-weight': 700,
    fill: PALETTE.ink
  });

  svg.appendChild(
    createSvgElement('path', {
      d: `M ${barX} 48 L ${barX} 38 L ${barX + barW} 38 L ${barX + barW} 48`,
      fill: 'none',
      stroke: PALETTE.ink,
      'stroke-width': 2,
      'stroke-linecap': 'round'
    })
  );

  svg.appendChild(
    createSvgElement('rect', {
      x: barX,
      y: 56,
      width: leftW,
      height: 44,
      rx: 10,
      fill: PALETTE.amberSoft,
      stroke: PALETTE.amber,
      'stroke-width': 2
    })
  );
  addText(svg, barX + leftW / 2, 78, parts[0], {
    'font-size': 14,
    'font-weight': 700,
    fill: PALETTE.amberText
  });

  svg.appendChild(
    createSvgElement('rect', {
      x: barX + leftW + 6,
      y: 56,
      width: rightW,
      height: 44,
      rx: 10,
      fill: PALETTE.greenSoft,
      stroke: PALETTE.green,
      'stroke-width': 2
    })
  );
  addText(svg, barX + leftW + 6 + rightW / 2, 78, parts[1], {
    'font-size': 14,
    'font-weight': 700,
    fill: PALETTE.green
  });

  addText(svg, 210, 124, `${wholeLabel} − ${parts[0]} = ${parts[1]}`, {
    'font-size': 12.5,
    'font-weight': 600,
    fill: PALETTE.muted
  });

  return svg;
}

function renderTwoStepBridge(spec = {}) {
  const svg = createCanvasSvg('两步应用题桥梁示意图');
  const step1 = spec.step1 || '第一步计算';
  const bridge = spec.bridge || '桥梁（中间量）';
  const step2 = spec.step2 || '第二步求出结果';

  svg.appendChild(
    createSvgElement('rect', {
      x: 16,
      y: 46,
      width: 120,
      height: 48,
      rx: 10,
      fill: PALETTE.tealSoft,
      stroke: PALETTE.teal,
      'stroke-width': 2
    })
  );
  addText(svg, 76, 70, step1, {
    'font-size': 12,
    'font-weight': 600,
    fill: PALETTE.teal
  });

  svg.appendChild(
    createSvgElement('path', {
      d: 'M 138 70 L 154 70 M 149 65 L 155 70 L 149 75',
      fill: 'none',
      stroke: PALETTE.ink,
      'stroke-width': 2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round'
    })
  );

  svg.appendChild(
    createSvgElement('rect', {
      x: 158,
      y: 38,
      width: 106,
      height: 64,
      rx: 12,
      fill: PALETTE.amberSoft,
      stroke: PALETTE.amber,
      'stroke-width': 2.5
    })
  );
  addText(svg, 211, 56, '桥梁（中间量）', {
    'font-size': 11,
    'font-weight': 700,
    fill: PALETTE.amberText
  });
  addText(svg, 211, 82, bridge, {
    'font-size': 13.5,
    'font-weight': 700,
    fill: PALETTE.ink
  });

  svg.appendChild(
    createSvgElement('path', {
      d: 'M 266 70 L 282 70 M 277 65 L 283 70 L 277 75',
      fill: 'none',
      stroke: PALETTE.ink,
      'stroke-width': 2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round'
    })
  );

  svg.appendChild(
    createSvgElement('rect', {
      x: 286,
      y: 46,
      width: 118,
      height: 48,
      rx: 10,
      fill: PALETTE.greenSoft,
      stroke: PALETTE.green,
      'stroke-width': 2
    })
  );
  addText(svg, 345, 70, step2, {
    'font-size': 11.5,
    'font-weight': 600,
    fill: PALETTE.green
  });

  addText(svg, 210, 126, '先算出桥梁量，再进入第二步！', {
    'font-size': 12,
    fill: PALETTE.muted
  });

  return svg;
}

function renderDefaultPlaceholder(spec = {}, options = {}) {
  const svg = createCanvasSvg('草图画布占位');
  const subtitle = spec.label || options.levelLabel || '暂无对应草图';

  svg.appendChild(
    createSvgElement('rect', {
      x: 64,
      y: 34,
      width: 292,
      height: 80,
      rx: 12,
      fill: PALETTE.surface,
      stroke: PALETTE.border,
      'stroke-width': 1.5,
      'stroke-dasharray': '6 4'
    })
  );

  addText(svg, 210, 64, '草图画布已就绪', {
    'font-size': 15,
    'font-weight': 700,
    fill: PALETTE.teal
  });
  addText(svg, 210, 88, subtitle, {
    'font-size': 12.5,
    fill: PALETTE.muted
  });

  return svg;
}

export function registerVisualizer(type, renderer) {
  if (typeof type !== 'string' || !type.trim() || typeof renderer !== 'function') {
    throw new TypeError('registerVisualizer 需要有效的 type 字符串和渲染函数。');
  }
  registry.set(type.trim(), renderer);
}

export function hasVisualizer(type) {
  return registry.has(type);
}

export function clearVisualizer(containerEl) {
  if (!containerEl) return;
  while (containerEl.firstChild) {
    containerEl.removeChild(containerEl.firstChild);
  }
}

export function renderVisualizer(containerEl, spec = {}, options = {}) {
  if (!containerEl) {
    return {
      update() {},
      clear() {}
    };
  }

  const draw = (nextSpec = {}, nextOptions = {}) => {
    clearVisualizer(containerEl);
    const type = nextSpec && typeof nextSpec.type === 'string' ? nextSpec.type : '';
    const renderer = registry.get(type) || renderDefaultPlaceholder;
    const svg = renderer(nextSpec || {}, nextOptions || {});
    containerEl.appendChild(svg);
  };

  draw(spec, options);

  return {
    update(nextSpec, nextOptions = options) {
      draw(nextSpec, nextOptions);
    },
    clear() {
      clearVisualizer(containerEl);
    }
  };
}

registerVisualizer(VISUALIZER_TYPES.MULTIPLE_BAR, renderMultipleBar);
registerVisualizer(VISUALIZER_TYPES.EQUAL_GROUPS, renderEqualGroups);
registerVisualizer(VISUALIZER_TYPES.PART_WHOLE, renderPartWhole);
registerVisualizer(VISUALIZER_TYPES.COMPARE_BAR, renderCompareBar);
registerVisualizer(VISUALIZER_TYPES.TWO_STEP_BRIDGE, renderTwoStepBridge);
