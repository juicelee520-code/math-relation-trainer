import {
  getState,
  subscribe,
  recordQuestionResult,
  recordPracticeActivity,
  getErrorTagStats,
  getErrorTagLabel,
  exportBackup,
  importBackup,
  resetAll
} from './store.js';
import {
  isSpeechSupported,
  toggleSpeak,
  speak,
  stop as stopSpeech
} from './speech.js';
import { renderVisualizer } from './visualizers.js';

const LEVELS = {
  1: { id: 1, name: '穿衣服', desc: '看算式反推' },
  2: { id: 2, name: '遮数字', desc: '脱敏防猜题' },
  3: { id: 3, name: '拼积木', desc: '正向拼关系' },
  4: { id: 4, name: '找桥梁', desc: '两步应用题' }
};

const ROUND_SIZE = 5;

const DEFAULT_QUEUE_IDS = {
  1: ['q01', 'q05', 'q07', 'q04', 'q09'],
  2: ['q02', 'q06', 'q08', 'q03', 'q10'],
  3: ['q01', 'q05', 'q07', 'q04', 'q09'],
  4: ['q09', 'q10', 'q11', 'q12', 'q09'],
  daily: ['q01', 'q06', 'q07', 'q04', 'q09']
};

const OPERATOR_CHOICES = [
  { symbol: '+', label: '加' },
  { symbol: '−', label: '减' },
  { symbol: '×', label: '乘' },
  { symbol: '÷', label: '除' }
];

const OP_DISTRACTORS = {
  '÷': ['×', '−'],
  '×': ['÷', '+'],
  '−': ['+', '÷'],
  '+': ['−', '×']
};

const TEMPLATE_BANK = [
  '几倍数 ÷ 倍数 = 1倍数',
  '1倍数 × 倍数 = 几倍数',
  '几倍数 + 多出的数 = 最终数量',
  '几倍数 − 少了的数 = 最终数量',
  '较大数 − 相差数 = 较小数',
  '较小数 + 相差数 = 较大数',
  '每份数 × 份数 = 总数',
  '总数 ÷ 份数 = 每份数',
  '总数 ÷ 每份数 = 份数',
  '单价 × 数量 = 总价',
  '总价 ÷ 数量 = 单价',
  '总价 ÷ 单价 = 数量',
  '速度 × 时间 = 路程',
  '路程 ÷ 时间 = 速度',
  '路程 ÷ 速度 = 时间',
  '付出的钱 − 花掉的总价 = 找回的钱',
  '部分数 + 另一部分数 = 总数'
];

const TRAP_TEMPLATE_MAP = {
  see_multiple_always_multiply: ['1倍数 × 倍数 = 几倍数', '较大数 − 相差数 = 较小数'],
  multiple_direction_mix: ['几倍数 ÷ 倍数 = 1倍数', '较小数 + 相差数 = 较大数'],
  see_more_always_add: ['较小数 + 相差数 = 较大数', '1倍数 × 倍数 = 几倍数'],
  see_less_always_subtract: ['较大数 − 相差数 = 较小数', '总数 ÷ 份数 = 每份数'],
  shopping_relation_mix: ['单价 × 数量 = 总价', '总价 ÷ 数量 = 单价'],
  motion_relation_mix: ['速度 × 时间 = 路程', '路程 ÷ 时间 = 速度'],
  multiple_plus_minus_order: ['几倍数 − 少了的数 = 最终数量', '几倍数 + 多出的数 = 最终数量'],
  unitary_step_confusion: ['每份数 × 份数 = 总数', '总数 ÷ 份数 = 每份数'],
  total_regroup_confusion: ['总数 ÷ 份数 = 每份数', '每份数 × 份数 = 总数']
};

const COMMUTATIVE_OPS = new Set(['+', '×']);

const session = {
  questions: [],
  datasetLoaded: false,
  datasetError: '',
  mode: 'level', // 'level' | 'daily' | 'wrong_focus'
  levelId: 1,
  targetErrorTag: '',
  queue: [], // [{ question, playMode: 'dress'|'mask'|'blocks'|'bridge', isWrongFocus?, focusTagLabel? }]
  currentIndex: 0,
  totalDots: ROUND_SIZE,
  currentQuestion: null,
  currentStepIndex: 0,
  activePlayMode: 'dress',
  hintLevel: 0,
  hadWrongOnCurrentQuestion: false,
  stepSolved: false,
  questionSolved: false,
  roundStars: 0,
  roundCorrectCount: 0,

  // Chip / slot interaction state (dress, blocks, bridge step1/step2)
  selectedChipId: null,
  slotItems: [],
  chips: [], // [{ id, text, kind: 'term'|'op' }]

  // Level 2 (mask) state
  selectedOperator: null,
  selectedTemplate: null,
  templateChoices: [],
  operatorFeedback: {},
  templateFeedback: {},
  isPeeking: false,
  peekSecondsLeft: 0,
  peekTimerId: null,
  peekIntervalId: null,

  // Level 3 (blocks) state
  blocksPhase: 'build_formula', // 'build_formula' | 'choose_equation'
  equationChoices: [],
  selectedEquation: null,
  equationFeedback: {},

  // Level 4 (bridge) state
  bridgePhase: 'pick_bridge', // 'pick_bridge' | 'step1' | 'step2' | 'done'
  bridgeCandidates: [], // [{ id, text, state: ''|'wrong'|'correct' }]
  bridgeConnected: false,
  bridgeAnimateConnector: false,
  bridgeStep1FormulaText: '',
  bridgeStep2FormulaText: '',

  sketchController: null,
  lastFocusedBeforeModal: null
};

const els = {};

function cacheElements() {
  const ids = [
    'view-home',
    'view-practice',
    'home-stars-count',
    'home-streak-badge',
    'home-streak-count',
    'btn-open-parent',
    'btn-daily-practice',
    'btn-back-home',
    'practice-level-title',
    'practice-progress-dots',
    'practice-stars-count',
    'data-status-banner',
    'practice-stem-card',
    'question-stem',
    'btn-peek-original',
    'btn-speak',
    'btn-speak-label',
    'practice-workbench-card',
    'workbench-label',
    'workbench-hint',
    'step-badge',
    'slot-container',
    'abstract-formula-card',
    'abstract-formula-text',
    'concrete-formula-sub',
    'practice-feedback',
    'practice-sketch-drawer',
    'btn-toggle-sketch',
    'sketch-toggle-label',
    'sketch-panel',
    'sketch-canvas-host',
    'practice-pool-card',
    'pool-label',
    'selection-hint',
    'chip-pool',
    'session-complete',
    'complete-correct',
    'complete-stars',
    'complete-streak',
    'btn-play-again',
    'btn-complete-home',
    'practice-actions',
    'btn-hint',
    'btn-reset-slots',
    'btn-submit-answer',
    'modal-parent',
    'btn-close-parent',
    'parent-stars',
    'parent-streak',
    'parent-practiced',
    'error-tag-list',
    'btn-practice-wrong',
    'btn-export-json',
    'btn-import-json',
    'input-import-json',
    'btn-reset-progress',
    'reset-confirm-bar',
    'btn-cancel-reset',
    'btn-confirm-reset',
    'parent-feedback'
  ];

  for (const id of ids) {
    els[id] = document.getElementById(id);
  }
  els.levelButtons = Array.from(document.querySelectorAll('[data-level]'));
}

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildOperatorChoices(correctOp) {
  const distractors = OP_DISTRACTORS[correctOp] || ['+', '−', '×', '÷'].filter((o) => o !== correctOp);
  return shuffle([correctOp, ...distractors.slice(0, 2)]);
}

function buildFallbackEquationChoices(mapping, operator, equation) {
  const a = Number(mapping[0]?.number);
  const b = Number(mapping[1]?.number);
  const choices = [equation];
  if (Number.isFinite(a) && Number.isFinite(b)) {
    const altOps = (OP_DISTRACTORS[operator] || ['+', '−']).slice(0, 2);
    for (const op of altOps) {
      let res = '';
      if (op === '+') res = a + b;
      else if (op === '−') res = a - b;
      else if (op === '×') res = a * b;
      else if (op === '÷' && b !== 0) res = Number((a / b).toFixed(2));
      const candidate = `${a} ${op} ${b} = ${res}`;
      if (!choices.includes(candidate)) choices.push(candidate);
    }
  }
  return choices.slice(0, 3);
}

function normalizeStep(rawStep, index) {
  if (!rawStep || typeof rawStep !== 'object') return null;
  const mapping = Array.isArray(rawStep.mapping)
    ? rawStep.mapping
        .filter((m) => m && typeof m === 'object' && m.label)
        .map((m) => ({ number: m.number ?? '', label: String(m.label) }))
    : [];

  if (mapping.length < 3) return null;

  const operator = String(rawStep.operator || '÷');
  const equation = String(
    rawStep.equation || `${mapping[0].number} ${operator} ${mapping[1].number} = ${mapping[2].number}`
  );
  const equationChoices = Array.isArray(rawStep.equationChoices) && rawStep.equationChoices.length >= 2
    ? rawStep.equationChoices.map(String)
    : buildFallbackEquationChoices(mapping, operator, equation);

  const formula = Array.isArray(rawStep.formula) && rawStep.formula.length >= 5
    ? rawStep.formula.map(String)
    : [mapping[0].label, operator, mapping[1].label, '=', mapping[2].label];

  return {
    stepTitle: String(rawStep.stepTitle || `第 ${index + 1} 步`),
    equation,
    equationChoices,
    operator,
    mapping,
    formula,
    abstractFormula: String(rawStep.abstractFormula || '数量1 ○ 数量2 = 结果'),
    templateId: String(rawStep.templateId || ''),
    distractors: Array.isArray(rawStep.distractors) ? rawStep.distractors.map(String) : []
  };
}

function normalizeQuestion(raw, index) {
  if (!raw || typeof raw !== 'object') return null;
  const text = String(raw.text ?? raw.stem ?? raw.prompt ?? raw.question ?? '').trim();
  if (!text) return null;

  const maskedText = String(raw.maskedText ?? text).trim();
  const keywords = Array.isArray(raw.keywords)
    ? raw.keywords.map((k) => String(k).trim()).filter(Boolean)
    : [];

  const visual = raw.visual && typeof raw.visual === 'object'
    ? raw.visual
    : raw.visualizer && typeof raw.visualizer === 'object'
      ? raw.visualizer
      : null;

  const steps = Array.isArray(raw.steps)
    ? raw.steps.map((s, idx) => normalizeStep(s, idx)).filter(Boolean)
    : [];

  if (steps.length === 0) return null;

  const bridgeWord = String(
    raw.bridgeWord || (steps.length > 1 ? steps[0].mapping[2].label : '')
  ).trim();

  const bridgeDistractors = Array.isArray(raw.bridgeDistractors)
    ? raw.bridgeDistractors.map(String).filter((w) => w && w !== bridgeWord)
    : steps.length > 1
      ? [steps[0].mapping[0].label, steps[1].mapping[1].label, steps[1].mapping[2].label]
          .filter((w) => w && w !== bridgeWord)
      : [];

  return {
    id: String(raw.id ?? `q${index + 1}`),
    category: String(raw.category ?? 'multiple'),
    errorTag: String(raw.errorTag ?? 'unit_vs_total'),
    bridgeWord,
    bridgeDistractors,
    text,
    maskedText,
    keywords,
    visual,
    steps,
    hintText: String(raw.hintText ?? raw.hint ?? '先看清题目里的关键词，再想想每个数量之间的关系。')
  };
}

function normalizeDataset(raw) {
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.questions)
      ? raw.questions
      : Array.isArray(raw?.items)
        ? raw.items
        : [];
  return list.map((item, idx) => normalizeQuestion(item, idx)).filter(Boolean);
}

async function loadQuestions() {
  if (session.datasetLoaded && session.questions.length > 0) {
    return session.questions;
  }
  try {
    const response = await fetch('./data/questions.json', { cache: 'no-store' });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const raw = await response.json();
    const normalized = normalizeDataset(raw);
    if (normalized.length === 0) {
      throw new Error('题库中没有可用题目');
    }
    session.questions = normalized;
    session.datasetLoaded = true;
    session.datasetError = '';
    return normalized;
  } catch (err) {
    session.datasetLoaded = false;
    session.datasetError = `未能读取题库 ./data/questions.json（${err?.message || '请检查本地静态服务器'}）。`;
    return [];
  }
}

function pickModeForQuestion(question, fallbackMode) {
  if (question.steps.length >= 2) {
    return 'bridge';
  }
  return fallbackMode;
}

function buildWrongFocusQueue(targetTag) {
  const all = session.questions;
  const state = getState();
  const stats = getErrorTagStats();
  const activeTag = targetTag || stats[0]?.tag || '';
  const tagLabel = getErrorTagLabel(activeTag);

  const sortByWeakness = (list) => [...list].sort((a, b) => {
    const wa = state.questions?.[a.id]?.wrongCount || 0;
    const wb = state.questions?.[b.id]?.wrongCount || 0;
    if (wa !== wb) return wb - wa;
    return a.id.localeCompare(b.id);
  });

  const primary = sortByWeakness(all.filter((q) => q.errorTag === activeTag));
  const secondary = [];
  for (const stat of stats) {
    if (stat.tag === activeTag) continue;
    for (const q of sortByWeakness(all.filter((item) => item.errorTag === stat.tag))) {
      if (!primary.some((p) => p.id === q.id) && !secondary.some((s) => s.id === q.id)) {
        secondary.push(q);
      }
    }
  }

  const picked = [];
  for (const q of primary) {
    if (picked.length >= ROUND_SIZE) break;
    picked.push(q);
  }
  for (const q of secondary) {
    if (picked.length >= ROUND_SIZE) break;
    picked.push(q);
  }

  let idx = 0;
  const cyclePool = primary.length > 0 ? primary : all;
  while (picked.length < ROUND_SIZE && cyclePool.length > 0) {
    picked.push(cyclePool[idx % cyclePool.length]);
    idx += 1;
  }

  const singleModes = ['mask', 'blocks', 'dress'];
  return picked.map((question, i) => ({
    question,
    playMode: pickModeForQuestion(question, singleModes[i % singleModes.length]),
    isWrongFocus: true,
    focusTagLabel: question.errorTag === activeTag ? tagLabel : getErrorTagLabel(question.errorTag)
  }));
}

function buildDailyQueue() {
  const all = session.questions;
  const state = getState();
  const stats = getErrorTagStats();
  const queue = [];

  // Slot 1: 1 question from the top recorded errorTag (or q01 warm-up if no errors yet)
  let firstQ = null;
  let firstIsWrongFocus = false;
  let firstTagLabel = '';

  if (stats.length > 0) {
    const topTag = stats[0].tag;
    const tagMatches = all
      .filter((q) => q.errorTag === topTag)
      .sort((a, b) => {
        const wa = state.questions?.[a.id]?.wrongCount || 0;
        const wb = state.questions?.[b.id]?.wrongCount || 0;
        if (wa !== wb) return wb - wa;
        return a.id.localeCompare(b.id);
      });
    if (tagMatches.length > 0) {
      firstQ = tagMatches[0];
      firstIsWrongFocus = true;
      firstTagLabel = stats[0].label;
    }
  }

  if (!firstQ) {
    firstQ = all.find((q) => q.id === 'q01') || all[0];
  }

  queue.push({
    question: firstQ,
    playMode: pickModeForQuestion(firstQ, firstIsWrongFocus ? 'mask' : 'dress'),
    isWrongFocus: firstIsWrongFocus,
    focusTagLabel: firstTagLabel
  });

  // Slots 2-5: 4 distinct questions from the current bank, balancing categories & favoring unseen/wrong items
  const usedIds = new Set([firstQ.id]);
  const remaining = all.filter((q) => !usedIds.has(q.id));

  const rankRemaining = (q) => {
    const entry = state.questions?.[q.id];
    if (!entry) return 0;
    if (entry.status === 'wrong') return 1;
    return 2 + (entry.attempts || 0);
  };

  remaining.sort((a, b) => {
    const ra = rankRemaining(a);
    const rb = rankRemaining(b);
    if (ra !== rb) return ra - rb;
    return a.id.localeCompare(b.id);
  });

  // Try to sample diversely across all 8 categories among the remaining 4 slots
  const desiredCategories = [
    'multiple',
    'compare',
    'shopping',
    'motion',
    'two_step',
    'multiple_compound',
    'unitary',
    'total_regroup'
  ];
  const pickedRest = [];

  for (const cat of desiredCategories) {
    if (pickedRest.length >= ROUND_SIZE - 1) break;
    if (firstQ.category === cat) continue;
    const match = remaining.find((q) => q.category === cat && !usedIds.has(q.id));
    if (match) {
      pickedRest.push(match);
      usedIds.add(match.id);
    }
  }

  for (const q of remaining) {
    if (pickedRest.length >= ROUND_SIZE - 1) break;
    if (!usedIds.has(q.id)) {
      pickedRest.push(q);
      usedIds.add(q.id);
    }
  }

  const slotModes = ['dress', 'blocks', 'mask', 'blocks'];
  pickedRest.forEach((question, idx) => {
    queue.push({
      question,
      playMode: pickModeForQuestion(question, slotModes[idx % slotModes.length]),
      isWrongFocus: false,
      focusTagLabel: ''
    });
  });

  return queue;
}

function buildSessionQueue(mode, levelId, targetErrorTag = '') {
  const all = session.questions;
  if (all.length === 0) return [];

  if (mode === 'wrong_focus') {
    return buildWrongFocusQueue(targetErrorTag);
  }
  if (mode === 'daily') {
    return buildDailyQueue();
  }

  const byId = new Map(all.map((q) => [q.id, q]));
  const state = getState();
  const defaultIds = DEFAULT_QUEUE_IDS[levelId] || DEFAULT_QUEUE_IDS[1];
  const defaultOrderRank = new Map(defaultIds.map((id, idx) => [id, idx]));

  const pool = levelId === 4
    ? all.filter((q) => q.steps.length >= 2)
    : [...all];

  const candidateList = pool.length > 0 ? pool : [...all];

  const priority = (q) => {
    const entry = state.questions?.[q.id];
    const inDefault = defaultOrderRank.has(q.id);
    if (!entry) return inDefault ? 0 : 1;
    if (entry.status === 'wrong') return 0;
    return inDefault ? 2 : 3;
  };

  candidateList.sort((a, b) => {
    const pa = priority(a);
    const pb = priority(b);
    if (pa !== pb) return pa - pb;
    const ra = defaultOrderRank.has(a.id) ? defaultOrderRank.get(a.id) : 999;
    const rb = defaultOrderRank.has(b.id) ? defaultOrderRank.get(b.id) : 999;
    if (ra !== rb) return ra - rb;
    return a.id.localeCompare(b.id);
  });

  const picked = [];
  for (const q of candidateList) {
    if (picked.length >= ROUND_SIZE) break;
    picked.push(q);
  }

  let padIdx = 0;
  while (picked.length < ROUND_SIZE) {
    const fallbackId = defaultIds[padIdx % defaultIds.length];
    const fallbackQ = byId.get(fallbackId) || all[padIdx % all.length];
    picked.push(fallbackQ);
    padIdx += 1;
  }

  return picked.map((question) => {
    let playMode = 'dress';
    if (levelId === 1) playMode = 'dress';
    else if (levelId === 2) playMode = 'mask';
    else if (levelId === 3) playMode = 'blocks';
    else if (levelId === 4) playMode = pickModeForQuestion(question, 'blocks');
    return {
      question,
      playMode,
      isWrongFocus: false,
      focusTagLabel: ''
    };
  });
}

function getCurrentQueueEntry() {
  return session.queue[session.currentIndex] || null;
}

function getCurrentStep() {
  if (!session.currentQuestion) return null;
  if (session.activePlayMode === 'bridge') {
    const stepIdx = session.bridgePhase === 'step2' || session.bridgePhase === 'done' ? 1 : 0;
    return session.currentQuestion.steps[stepIdx] || session.currentQuestion.steps[0] || null;
  }
  return session.currentQuestion.steps[session.currentStepIndex] || session.currentQuestion.steps[0] || null;
}

function formatLocalDateFilename() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `math-relation-backup-${y}-${m}-${d}.json`;
}

function syncStoreUI(state = getState()) {
  if (els['home-stars-count']) {
    els['home-stars-count'].textContent = String(state.totalStars);
  }
  if (els['practice-stars-count']) {
    els['practice-stars-count'].textContent = String(state.totalStars);
  }
  if (els['home-streak-badge'] && els['home-streak-count']) {
    const hasStreak = state.streakDays > 0;
    els['home-streak-badge'].hidden = !hasStreak;
    els['home-streak-count'].textContent = String(state.streakDays);
  }
  if (els['modal-parent'] && !els['modal-parent'].hidden) {
    renderParentModal(state);
  }
}

function renderParentModal(state = getState()) {
  els['parent-stars'].textContent = String(state.totalStars);
  els['parent-streak'].textContent = String(state.streakDays);
  els['parent-practiced'].textContent = String(Object.keys(state.questions || {}).length);

  const listEl = els['error-tag-list'];
  listEl.innerHTML = '';

  const stats = getErrorTagStats();
  const wrongBtn = els['btn-practice-wrong'];

  if (stats.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'error-tag-empty';
    empty.textContent = '暂无错题记录。开始练习后，孩子各易错标签的出错次数会自动汇总在这里。';
    listEl.appendChild(empty);
    if (wrongBtn) {
      wrongBtn.disabled = true;
      wrongBtn.textContent = '只练错题（暂无错题记录）';
    }
    return;
  }

  if (wrongBtn) {
    wrongBtn.disabled = false;
    wrongBtn.textContent = `只练错题 · 专攻「${stats[0].label}」`;
  }

  const maxCount = Math.max(...stats.map((item) => item.count), 1);
  for (const item of stats) {
    const row = document.createElement('div');
    row.className = 'error-tag-row';

    const meta = document.createElement('div');
    meta.className = 'error-tag-meta';

    const nameWrap = document.createElement('span');
    const name = document.createElement('span');
    name.className = 'error-tag-name';
    name.textContent = item.label;
    nameWrap.appendChild(name);

    if (item.label !== item.tag) {
      const code = document.createElement('span');
      code.className = 'error-tag-code';
      code.textContent = `(${item.tag})`;
      nameWrap.appendChild(code);
    }

    const count = document.createElement('span');
    count.className = 'error-tag-count';
    count.textContent = `${item.count} 次`;

    meta.appendChild(nameWrap);
    meta.appendChild(count);

    const track = document.createElement('div');
    track.className = 'error-tag-bar-track';
    const fill = document.createElement('div');
    fill.className = 'error-tag-bar-fill';
    fill.style.width = `${Math.max(8, Math.round((item.count / maxCount) * 100))}%`;
    track.appendChild(fill);

    row.appendChild(meta);
    row.appendChild(track);
    listEl.appendChild(row);
  }
}

function setParentFeedback(message, isError = false) {
  const el = els['parent-feedback'];
  if (!el) return;
  if (!message) {
    el.hidden = true;
    el.textContent = '';
    el.classList.remove('is-error');
    return;
  }
  el.textContent = message;
  el.classList.toggle('is-error', isError);
  el.hidden = false;
}

function openParentModal() {
  stopSpeech();
  updateSpeakButtonUI(false);
  session.lastFocusedBeforeModal = document.activeElement;
  els['reset-confirm-bar'].hidden = true;
  setParentFeedback('');
  renderParentModal(getState());
  els['modal-parent'].hidden = false;
  els['btn-close-parent'].focus();
}

function closeParentModal(restoreFocus = true) {
  els['modal-parent'].hidden = true;
  els['reset-confirm-bar'].hidden = true;
  setParentFeedback('');
  if (
    restoreFocus &&
    session.lastFocusedBeforeModal &&
    typeof session.lastFocusedBeforeModal.focus === 'function'
  ) {
    session.lastFocusedBeforeModal.focus();
  }
}

function clearPeekTimers() {
  if (session.peekTimerId) {
    clearTimeout(session.peekTimerId);
    session.peekTimerId = null;
  }
  if (session.peekIntervalId) {
    clearInterval(session.peekIntervalId);
    session.peekIntervalId = null;
  }
  session.isPeeking = false;
  session.peekSecondsLeft = 0;
}

function updatePeekButtonUI() {
  const btn = els['btn-peek-original'];
  if (!btn) return;
  const shouldShow = session.activePlayMode === 'mask' && !session.questionSolved;
  btn.hidden = !shouldShow;
  if (!shouldShow) return;

  if (session.isPeeking) {
    btn.disabled = true;
    btn.classList.add('is-peeking');
    btn.textContent = `原题展示中（${session.peekSecondsLeft}秒）`;
  } else {
    btn.disabled = false;
    btn.classList.remove('is-peeking');
    btn.textContent = '偷看原题 2 秒';
  }
}

function handlePeekOriginal() {
  if (session.activePlayMode !== 'mask' || session.isPeeking || !session.currentQuestion) return;
  clearPeekTimers();
  session.isPeeking = true;
  session.peekSecondsLeft = 2;
  updatePeekButtonUI();
  renderStemText();
  if (els['btn-toggle-sketch'].getAttribute('aria-expanded') === 'true') {
    renderSketch();
  }

  session.peekIntervalId = setInterval(() => {
    session.peekSecondsLeft = Math.max(1, session.peekSecondsLeft - 1);
    updatePeekButtonUI();
  }, 1000);

  session.peekTimerId = setTimeout(() => {
    clearPeekTimers();
    updatePeekButtonUI();
    renderStemText();
    if (els['btn-toggle-sketch'].getAttribute('aria-expanded') === 'true') {
      renderSketch();
    }
  }, 2000);
}

function appendTextWithMaskSymbols(parent, text) {
  const parts = text.split(/([■▲●])/);
  for (const part of parts) {
    if (!part) continue;
    if (part === '■' || part === '▲' || part === '●') {
      const badge = document.createElement('span');
      badge.className = 'mask-symbol';
      badge.textContent = part;
      parent.appendChild(badge);
    } else {
      parent.appendChild(document.createTextNode(part));
    }
  }
}

function renderStemText() {
  const host = els['question-stem'];
  const q = session.currentQuestion;
  if (!host || !q) return;

  const sourceText = session.activePlayMode === 'mask' && !session.isPeeking
    ? q.maskedText
    : q.text;

  host.textContent = '';

  if (session.hintLevel < 1 || q.keywords.length === 0) {
    appendTextWithMaskSymbols(host, sourceText);
    return;
  }

  const sortedKeywords = [...new Set(q.keywords)].sort((a, b) => b.length - a.length);
  const ranges = [];

  for (const kw of sortedKeywords) {
    let from = 0;
    while (from < sourceText.length) {
      const idx = sourceText.indexOf(kw, from);
      if (idx === -1) break;
      const end = idx + kw.length;
      const overlaps = ranges.some((r) => idx < r.end && end > r.start);
      if (!overlaps) {
        ranges.push({ start: idx, end });
      }
      from = end;
    }
  }

  ranges.sort((a, b) => a.start - b.start);

  let cursor = 0;
  for (const range of ranges) {
    if (range.start > cursor) {
      appendTextWithMaskSymbols(host, sourceText.slice(cursor, range.start));
    }
    const mark = document.createElement('mark');
    mark.className = 'kw-highlight';
    appendTextWithMaskSymbols(mark, sourceText.slice(range.start, range.end));
    host.appendChild(mark);
    cursor = range.end;
  }

  if (cursor < sourceText.length) {
    appendTextWithMaskSymbols(host, sourceText.slice(cursor));
  }
}

function showPracticeFeedback(message, tone = 'info') {
  const el = els['practice-feedback'];
  if (!el) return;
  if (!message) {
    el.hidden = true;
    el.textContent = '';
    el.className = 'practice-feedback';
    return;
  }
  el.textContent = message;
  el.className = `practice-feedback is-${tone}`;
  el.hidden = false;
}

function hideAbstractFormula() {
  els['abstract-formula-card'].hidden = true;
  els['abstract-formula-text'].textContent = '';
  els['concrete-formula-sub'].hidden = true;
  els['concrete-formula-sub'].textContent = '';
}

function revealAbstractFormula(step, showConcrete = false, customSubText = '') {
  els['abstract-formula-text'].textContent = step.abstractFormula;
  if (customSubText) {
    els['concrete-formula-sub'].textContent = customSubText;
    els['concrete-formula-sub'].hidden = false;
  } else if (showConcrete && Array.isArray(step.formula)) {
    els['concrete-formula-sub'].textContent = `对应关系：${step.formula.join(' ')}`;
    els['concrete-formula-sub'].hidden = false;
  } else {
    els['concrete-formula-sub'].hidden = true;
    els['concrete-formula-sub'].textContent = '';
  }
  els['abstract-formula-card'].hidden = false;
}

function updateSpeakButtonUI(speaking) {
  els['btn-speak'].classList.toggle('is-speaking', speaking);
  els['btn-speak'].setAttribute('aria-pressed', speaking ? 'true' : 'false');
  els['btn-speak-label'].textContent = speaking ? '停止' : '读题';
  els['btn-speak'].setAttribute('aria-label', speaking ? '停止朗读' : '朗读题目');
}

function updateHintButtonUI() {
  const btn = els['btn-hint'];
  if (!btn) return;
  if (session.hintLevel === 0) btn.textContent = '提示';
  else if (session.hintLevel === 1) btn.textContent = '提示 (1/3)';
  else if (session.hintLevel === 2) btn.textContent = '提示 (2/3)';
  else btn.textContent = '再听提示';
}

function updateSubmitAndResetButtons() {
  const submitBtn = els['btn-submit-answer'];
  const resetBtn = els['btn-reset-slots'];
  const hintBtn = els['btn-hint'];

  if (session.questionSolved) {
    const isLastQuestion = session.currentIndex >= session.queue.length - 1;
    submitBtn.textContent = isLastQuestion ? '查看本轮战绩' : '下一题 →';
    resetBtn.disabled = true;
    hintBtn.disabled = false;
    return;
  }

  if (
    session.activePlayMode !== 'bridge' &&
    session.stepSolved &&
    session.currentQuestion &&
    session.currentStepIndex < session.currentQuestion.steps.length - 1
  ) {
    submitBtn.textContent = `进入第 ${session.currentStepIndex + 2} 步 →`;
    resetBtn.disabled = true;
    hintBtn.disabled = false;
    return;
  }

  submitBtn.textContent = '确定';
  resetBtn.disabled = false;
  hintBtn.disabled = false;
}

function renderProgressDots(activeIndex = 0, total = ROUND_SIZE, markCurrentDone = false) {
  const host = els['practice-progress-dots'];
  host.innerHTML = '';
  const shown = Math.min(activeIndex + 1, total);
  host.setAttribute('aria-label', `当前练习进度：第 ${shown} 题，共 ${total} 题`);
  for (let i = 0; i < total; i += 1) {
    const dot = document.createElement('span');
    dot.className = 'progress-dot';
    dot.setAttribute('aria-hidden', 'true');
    if (i < activeIndex || (markCurrentDone && i === activeIndex)) {
      dot.classList.add('is-done');
    } else if (i === activeIndex) {
      dot.classList.add('is-current');
    }
    host.appendChild(dot);
  }
}

function togglePracticeContentVisibility(showComplete) {
  els['practice-stem-card'].hidden = showComplete;
  els['practice-workbench-card'].hidden = showComplete;
  els['practice-sketch-drawer'].hidden = showComplete;
  els['practice-pool-card'].hidden = showComplete;
  els['practice-actions'].hidden = showComplete;
  els['session-complete'].hidden = !showComplete;
}

function buildTemplateChoices(question, step) {
  const correct = step.abstractFormula;
  const preferredDistractors = TRAP_TEMPLATE_MAP[question.errorTag] || [];
  const chosen = [];

  for (const tpl of preferredDistractors) {
    if (tpl && tpl !== correct && !chosen.includes(tpl)) chosen.push(tpl);
    if (chosen.length >= 2) break;
  }

  if (question.steps.length >= 2 && chosen.length < 2) {
    const contrast = step.operator === '×'
      ? '总数 ÷ 份数 = 每份数'
      : step.operator === '÷'
        ? '每份数 × 份数 = 总数'
        : step.operator === '−'
          ? '部分数 + 另一部分数 = 总数'
          : '付出的钱 − 花掉的总价 = 找回的钱';
    if (contrast !== correct && !chosen.includes(contrast)) chosen.push(contrast);
  }

  for (const tpl of TEMPLATE_BANK) {
    if (chosen.length >= 2) break;
    if (tpl !== correct && !chosen.includes(tpl)) chosen.push(tpl);
  }

  return shuffle([correct, ...chosen.slice(0, 2)]);
}

function buildTermAndOpSlots(step, lockBridgeWord = '') {
  const entries = [
    { kind: 'slot', slotIndex: 0, slotKind: 'term', expected: step.mapping[0].label, number: step.mapping[0].number },
    { kind: 'slot', slotIndex: 1, slotKind: 'op', expected: step.operator, number: '' },
    { kind: 'slot', slotIndex: 2, slotKind: 'term', expected: step.mapping[1].label, number: step.mapping[1].number },
    { kind: 'op', text: '=' },
    { kind: 'slot', slotIndex: 3, slotKind: 'term', expected: step.mapping[2].label, number: step.mapping[2].number }
  ];

  return entries.map((item) => {
    if (item.kind !== 'slot') return item;
    const isLocked = Boolean(lockBridgeWord && item.slotKind === 'term' && item.expected === lockBridgeWord);
    return {
      ...item,
      label: item.slotKind === 'op' ? '符号' : '点此放入',
      chipId: null,
      locked: isLocked,
      placedText: isLocked ? lockBridgeWord : '',
      state: isLocked ? 'bridge' : ''
    };
  });
}

function buildTermAndOpChips(step, excludeWord = '') {
  const termTexts = shuffle([
    ...step.mapping.map((m) => m.label).filter((w) => w !== excludeWord),
    ...step.distractors.filter((w) => w !== excludeWord)
  ]);

  const opTexts = buildOperatorChoices(step.operator);

  const termChips = termTexts.map((text, idx) => ({
    id: `term-${idx}`,
    text,
    kind: 'term'
  }));
  const opChips = opTexts.map((text, idx) => ({
    id: `op-${idx}`,
    text,
    kind: 'op'
  }));

  return [...termChips, ...opChips];
}

function prepareStepState(question, step) {
  session.stepSolved = false;
  session.selectedChipId = null;
  session.selectedOperator = null;
  session.selectedTemplate = null;
  session.operatorFeedback = {};
  session.templateFeedback = {};
  session.blocksPhase = 'build_formula';
  session.equationChoices = [];
  session.selectedEquation = null;
  session.equationFeedback = {};

  els['practice-pool-card'].classList.remove('is-equation-stage');

  if (session.activePlayMode === 'mask') {
    session.chips = [];
    session.slotItems = [];
    session.templateChoices = buildTemplateChoices(question, step);
    return;
  }

  if (session.activePlayMode === 'blocks') {
    session.slotItems = buildTermAndOpSlots(step, '');
    session.chips = buildTermAndOpChips(step, '');
    session.equationChoices = shuffle(step.equationChoices);
    return;
  }

  // Level 1: dress mode (numbers shown above empty slots, fixed operator)
  const chipTexts = shuffle([
    ...step.mapping.map((m) => m.label),
    ...step.distractors
  ]);

  session.chips = chipTexts.map((text, idx) => ({
    id: `chip-${idx}`,
    text,
    kind: 'term'
  }));

  session.slotItems = [
    { kind: 'slot', slotIndex: 0, slotKind: 'term', number: step.mapping[0].number, expected: step.mapping[0].label, label: '点此贴词块', chipId: null, locked: false, placedText: '', state: '' },
    { kind: 'op', text: step.operator },
    { kind: 'slot', slotIndex: 1, slotKind: 'term', number: step.mapping[1].number, expected: step.mapping[1].label, label: '点此贴词块', chipId: null, locked: false, placedText: '', state: '' },
    { kind: 'op', text: '=' },
    { kind: 'slot', slotIndex: 2, slotKind: 'term', number: step.mapping[2].number, expected: step.mapping[2].label, label: '点此贴词块', chipId: null, locked: false, placedText: '', state: '' }
  ];
}

function prepareBridgeQuestion(question) {
  session.bridgePhase = 'pick_bridge';
  session.bridgeConnected = false;
  session.bridgeAnimateConnector = false;
  session.bridgeStep1FormulaText = '';
  session.bridgeStep2FormulaText = '';
  session.selectedChipId = null;
  session.slotItems = [];
  session.chips = [];

  const candidateTexts = shuffle([
    question.bridgeWord,
    ...question.bridgeDistractors.slice(0, 3)
  ]);

  session.bridgeCandidates = candidateTexts.map((text, idx) => ({
    id: `bridge-${idx}`,
    text,
    state: ''
  }));
}

function prepareBridgeStep(stepIndex) {
  const q = session.currentQuestion;
  const step = q?.steps[stepIndex];
  if (!q || !step) return;
  session.currentStepIndex = stepIndex;
  session.selectedChipId = null;
  session.slotItems = buildTermAndOpSlots(step, q.bridgeWord);
  session.chips = buildTermAndOpChips(step, q.bridgeWord);
}

function getChipById(chipId) {
  return session.chips.find((c) => c.id === chipId) || null;
}

function isChipUsed(chipId) {
  return session.slotItems.some((item) => item.kind === 'slot' && item.chipId === chipId);
}

function updateSelectionHint() {
  if (!els['selection-hint']) return;

  if (session.activePlayMode === 'mask') {
    if (session.stepSolved) els['selection-hint'].textContent = '回答正确';
    else if (session.selectedTemplate) els['selection-hint'].textContent = '已选模板，点击“确定”提交';
    else els['selection-hint'].textContent = '选出最符合题意的关系式';
    return;
  }

  if (session.activePlayMode === 'blocks' && session.blocksPhase === 'choose_equation') {
    if (session.stepSolved) els['selection-hint'].textContent = '关系式和算式都对啦';
    else if (session.selectedEquation) els['selection-hint'].textContent = '已选算式，点“确定”领星星';
    else els['selection-hint'].textContent = '点击选出正确算式';
    return;
  }

  if (session.activePlayMode === 'bridge' && session.bridgePhase === 'pick_bridge') {
    els['selection-hint'].textContent = '点选一个「中间量」接通两步';
    return;
  }

  if (session.activePlayMode === 'bridge' && session.bridgePhase === 'done') {
    els['selection-hint'].textContent = '两步全部打通！';
    return;
  }

  if (session.stepSolved) {
    els['selection-hint'].textContent = '已变身中文关系式';
  } else if (session.selectedChipId) {
    const chip = getChipById(session.selectedChipId);
    if (chip?.kind === 'op') {
      els['selection-hint'].textContent = `已选符号「${chip.text}」，点“符号”槽位`;
    } else if (chip) {
      els['selection-hint'].textContent = `已选「${chip.text}」，点文字槽位`;
    }
  } else {
    els['selection-hint'].textContent =
      session.activePlayMode === 'blocks' || session.activePlayMode === 'bridge'
        ? '先点词块或橙色符号块'
        : '点击一个词块选中';
  }
}

function createSlotButton(item, selectedChip, lockedOverride = false) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'slot-btn';
  if (item.slotKind === 'op') btn.classList.add('slot-op');
  btn.dataset.slotIndex = String(item.slotIndex);

  if (item.locked) {
    btn.classList.add('is-bridge-locked');
    btn.disabled = true;
    btn.textContent = item.placedText;
    btn.setAttribute('aria-label', `已锁定桥梁词块：${item.placedText}`);
    return btn;
  }

  btn.disabled = lockedOverride;

  const placedChip = item.chipId ? getChipById(item.chipId) : null;
  if (placedChip) {
    btn.classList.add('is-filled');
    btn.textContent = placedChip.text;
    btn.setAttribute('aria-label', `槽位 ${item.slotIndex + 1} 已放入 ${placedChip.text}${lockedOverride ? '' : '，点击可移回'}`);
  } else {
    btn.textContent = item.label;
    btn.setAttribute('aria-label', item.slotKind === 'op' ? '空符号槽位' : `空槽位 ${item.slotIndex + 1}`);
  }

  const isCompatible = selectedChip && selectedChip.kind === item.slotKind;
  if (isCompatible && !lockedOverride) {
    btn.classList.add('is-ready');
  }
  if (item.state === 'correct') btn.classList.add('is-correct');
  else if (item.state === 'wrong') btn.classList.add('is-wrong');

  btn.addEventListener('click', () => handleSlotClick(item.slotIndex));
  return btn;
}

function renderChipPoolItems(chipPool, disabledAll = false) {
  chipPool.innerHTML = '';
  chipPool.className = 'chip-pool';

  for (const chip of session.chips) {
    const used = isChipUsed(chip.id);
    const selected = session.selectedChipId === chip.id;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip';
    if (chip.kind === 'op') btn.classList.add('chip-op');
    btn.textContent = chip.text;
    btn.dataset.chipId = chip.id;
    btn.disabled = used || disabledAll;
    btn.setAttribute('aria-pressed', selected ? 'true' : 'false');

    if (used) btn.classList.add('is-used');
    if (selected) btn.classList.add('is-selected');

    btn.addEventListener('click', () => handleChipClick(chip.id));
    chipPool.appendChild(btn);
  }
}

function renderDressUI() {
  const slotContainer = els['slot-container'];
  const chipPool = els['chip-pool'];
  slotContainer.innerHTML = '';
  slotContainer.className = 'slot-row-host';
  els['practice-pool-card'].classList.remove('is-equation-stage');

  els['workbench-label'].textContent = '给算式穿衣服';
  els['workbench-hint'].textContent = session.stepSolved
    ? '数字退场，留下中文关系式！'
    : '先点下方词块，再点数字下方的空槽';
  els['pool-label'].textContent = '词块池';

  const selectedChip = session.selectedChipId ? getChipById(session.selectedChipId) : null;
  const row = document.createElement('div');
  row.className = 'dress-equation-row';
  if (session.stepSolved) row.classList.add('is-transformed');

  for (const item of session.slotItems) {
    if (item.kind === 'op') {
      const op = document.createElement('span');
      op.className = 'slot-operator';
      op.textContent = item.text;
      op.setAttribute('aria-hidden', 'true');
      row.appendChild(op);
      continue;
    }

    const col = document.createElement('div');
    col.className = 'dress-column';

    const numWrap = document.createElement('div');
    numWrap.className = 'dress-num-wrap';
    const numEl = document.createElement('span');
    numEl.className = 'dress-num';
    numEl.textContent = String(item.number);
    numWrap.appendChild(numEl);

    col.appendChild(numWrap);
    col.appendChild(createSlotButton(item, selectedChip, session.stepSolved));
    row.appendChild(col);
  }

  slotContainer.appendChild(row);
  renderChipPoolItems(chipPool, session.stepSolved);
  updateSelectionHint();
}

function renderBlocksUI() {
  const slotContainer = els['slot-container'];
  const chipPool = els['chip-pool'];
  slotContainer.innerHTML = '';
  slotContainer.className = 'slot-row-host';

  const isEqStage = session.blocksPhase === 'choose_equation';
  els['practice-pool-card'].classList.toggle('is-equation-stage', isEqStage);

  els['workbench-label'].textContent = '拼出数量关系';
  els['workbench-hint'].textContent = isEqStage
    ? '关系式已拼好！请在下方选出对应算式'
    : '隐藏算式，用词块和符号拼出关系式';

  const selectedChip = session.selectedChipId ? getChipById(session.selectedChipId) : null;
  const row = document.createElement('div');
  row.className = 'slot-row';

  for (const item of session.slotItems) {
    if (item.kind === 'op') {
      const op = document.createElement('span');
      op.className = 'slot-operator';
      op.textContent = item.text;
      op.setAttribute('aria-hidden', 'true');
      row.appendChild(op);
      continue;
    }
    row.appendChild(createSlotButton(item, selectedChip, isEqStage || session.stepSolved));
  }
  slotContainer.appendChild(row);

  if (isEqStage) {
    els['pool-label'].textContent = '算式选项';
    chipPool.innerHTML = '';
    chipPool.className = 'equation-list';

    for (const eq of session.equationChoices) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'equation-btn';
      btn.dataset.equation = eq;
      btn.textContent = eq;
      btn.disabled = session.stepSolved;
      btn.setAttribute('aria-pressed', session.selectedEquation === eq ? 'true' : 'false');

      if (session.selectedEquation === eq) btn.classList.add('is-selected');
      const status = session.equationFeedback[eq];
      if (status === 'correct') btn.classList.add('is-correct');
      if (status === 'wrong') btn.classList.add('is-wrong');

      btn.addEventListener('click', () => {
        if (session.stepSolved) return;
        session.selectedEquation = eq;
        session.equationFeedback = {};
        showPracticeFeedback('');
        renderBlocksUI();
      });

      chipPool.appendChild(btn);
    }
  } else {
    els['pool-label'].textContent = '词块与符号池';
    renderChipPoolItems(chipPool, session.stepSolved);
  }

  updateSelectionHint();
}

function buildBridgeConnectorElement() {
  const q = session.currentQuestion;
  const connector = document.createElement('div');
  connector.className = 'bridge-connector';
  if (session.bridgeConnected) connector.classList.add('is-connected');

  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 260 38');
  svg.setAttribute('width', '260');
  svg.setAttribute('height', '38');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'bridge-connector-svg');

  const lineBase = document.createElementNS(ns, 'line');
  lineBase.setAttribute('x1', '130');
  lineBase.setAttribute('y1', '0');
  lineBase.setAttribute('x2', '130');
  lineBase.setAttribute('y2', '31');
  lineBase.setAttribute('class', 'bridge-line-base');
  svg.appendChild(lineBase);

  const lineGlow = document.createElementNS(ns, 'line');
  lineGlow.setAttribute('x1', '130');
  lineGlow.setAttribute('y1', '0');
  lineGlow.setAttribute('x2', '130');
  lineGlow.setAttribute('y2', '31');
  lineGlow.setAttribute('class', 'bridge-line-glow');
  if (session.bridgeConnected && !session.bridgeAnimateConnector) {
    lineGlow.style.strokeDashoffset = '0';
    lineGlow.style.animation = 'none';
  }
  svg.appendChild(lineGlow);

  const arrow = document.createElementNS(ns, 'polygon');
  arrow.setAttribute('points', '124,30 136,30 130,38');
  arrow.setAttribute('class', 'bridge-arrow-head');
  svg.appendChild(arrow);

  const pill = document.createElement('span');
  pill.className = 'bridge-pill';
  if (session.bridgeConnected) {
    pill.textContent = `★ 桥梁：${q.bridgeWord}`;
    if (!session.bridgeAnimateConnector) {
      pill.style.animation = 'none';
    }
  } else {
    pill.textContent = '待选中间量（桥梁）';
  }

  connector.appendChild(svg);
  connector.appendChild(pill);
  return connector;
}

function renderBridgeUI() {
  const q = session.currentQuestion;
  const slotContainer = els['slot-container'];
  const chipPool = els['chip-pool'];
  slotContainer.innerHTML = '';
  slotContainer.className = 'slot-row-host';
  els['practice-pool-card'].classList.remove('is-equation-stage');

  els['workbench-label'].textContent = '两步桥梁工作台';
  if (session.bridgePhase === 'pick_bridge') {
    els['workbench-hint'].textContent = '先从下方点中“中间量（桥梁）”接通两步';
  } else if (session.bridgePhase === 'step1') {
    els['workbench-hint'].textContent = '桥梁已接通！先完成第 1 步关系式';
  } else if (session.bridgePhase === 'step2') {
    els['workbench-hint'].textContent = '第 1 步完成！用桥梁完成第 2 步';
  } else {
    els['workbench-hint'].textContent = '两步关系式全部接通！';
  }

  const selectedChip = session.selectedChipId ? getChipById(session.selectedChipId) : null;
  const board = document.createElement('div');
  board.className = 'bridge-board';

  // Upper Box: Step 1
  const box1 = document.createElement('div');
  box1.className = 'bridge-step-box';
  if (session.bridgePhase === 'pick_bridge') {
    box1.classList.add('is-locked-step');
    box1.innerHTML = '<div class="bridge-step-head"><span class="bridge-step-tag">第 1 步</span><span class="bridge-step-status">待接通</span></div><p class="bridge-preview-text">先算出 [ ？桥梁中间量 ]</p>';
  } else if (session.bridgePhase === 'step1') {
    box1.classList.add('is-active-step');
    const head = document.createElement('div');
    head.className = 'bridge-step-head';
    head.innerHTML = '<span class="bridge-step-tag">第 1 步 · 算出桥梁</span><span class="bridge-step-status">进行中</span>';
    const row = document.createElement('div');
    row.className = 'bridge-slot-row';
    for (const item of session.slotItems) {
      if (item.kind === 'op') {
        const op = document.createElement('span');
        op.className = 'slot-operator';
        op.textContent = item.text;
        op.setAttribute('aria-hidden', 'true');
        row.appendChild(op);
      } else {
        row.appendChild(createSlotButton(item, selectedChip, false));
      }
    }
    box1.appendChild(head);
    box1.appendChild(row);
  } else {
    box1.classList.add('is-done-step');
    const p = document.createElement('p');
    p.className = 'bridge-done-formula';
    p.textContent = `✓ 第 1 步：${session.bridgeStep1FormulaText}`;
    box1.appendChild(p);
  }

  // Connector
  const connector = buildBridgeConnectorElement();

  // Lower Box: Step 2
  const box2 = document.createElement('div');
  box2.className = 'bridge-step-box';
  if (session.bridgePhase === 'pick_bridge' || session.bridgePhase === 'step1') {
    box2.classList.add('is-locked-step');
    const statusText = session.bridgePhase === 'step1' ? '完成第 1 步后解锁' : '待接通';
    box2.innerHTML = `<div class="bridge-step-head"><span class="bridge-step-tag">第 2 步</span><span class="bridge-step-status">${statusText}</span></div><p class="bridge-preview-text">用 [ ${session.bridgeConnected ? q.bridgeWord : '？桥梁中间量'} ] 算出最终结果</p>`;
  } else if (session.bridgePhase === 'step2') {
    box2.classList.add('is-active-step');
    const head = document.createElement('div');
    head.className = 'bridge-step-head';
    head.innerHTML = '<span class="bridge-step-tag">第 2 步 · 算出结果</span><span class="bridge-step-status">进行中</span>';
    const row = document.createElement('div');
    row.className = 'bridge-slot-row';
    for (const item of session.slotItems) {
      if (item.kind === 'op') {
        const op = document.createElement('span');
        op.className = 'slot-operator';
        op.textContent = item.text;
        op.setAttribute('aria-hidden', 'true');
        row.appendChild(op);
      } else {
        row.appendChild(createSlotButton(item, selectedChip, false));
      }
    }
    box2.appendChild(head);
    box2.appendChild(row);
  } else {
    box2.classList.add('is-done-step');
    const p = document.createElement('p');
    p.className = 'bridge-done-formula';
    p.textContent = `✓ 第 2 步：${session.bridgeStep2FormulaText}`;
    box2.appendChild(p);
  }

  board.appendChild(box1);
  board.appendChild(connector);
  board.appendChild(box2);
  slotContainer.appendChild(board);

  // After rendering the one-shot draw animation, prevent re-triggering on subsequent taps
  if (session.bridgeAnimateConnector) {
    session.bridgeAnimateConnector = false;
  }

  // Chip pool area
  if (session.bridgePhase === 'pick_bridge') {
    els['pool-label'].textContent = '找中间量（桥梁）';
    chipPool.innerHTML = '';
    chipPool.className = 'chip-pool';

    for (const cand of session.bridgeCandidates) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip';
      btn.dataset.bridgeCandidate = cand.text;
      btn.textContent = cand.text;
      if (cand.state === 'wrong') btn.classList.add('is-wrong');
      btn.addEventListener('click', () => handleBridgeCandidateClick(cand));
      chipPool.appendChild(btn);
    }
  } else if (session.bridgePhase === 'done') {
    els['pool-label'].textContent = '词块与符号池';
    renderChipPoolItems(chipPool, true);
  } else {
    els['pool-label'].textContent = `第 ${session.bridgePhase === 'step1' ? '1' : '2'} 步词块与符号`;
    renderChipPoolItems(chipPool, false);
  }

  updateSelectionHint();
}

function renderMaskUI() {
  const slotContainer = els['slot-container'];
  const chipPool = els['chip-pool'];
  slotContainer.innerHTML = '';
  slotContainer.className = 'slot-row-host';
  chipPool.innerHTML = '';
  chipPool.className = 'template-list';
  els['practice-pool-card'].classList.remove('is-equation-stage');

  els['workbench-label'].textContent = '选择运算符号';
  els['workbench-hint'].textContent = session.stepSolved
    ? '判断正确！'
    : '不看数字，先想清楚该用加、减、乘还是除';
  els['pool-label'].textContent = '关系式模板';

  const opGrid = document.createElement('div');
  opGrid.className = 'op-grid';
  opGrid.setAttribute('role', 'group');
  opGrid.setAttribute('aria-label', '选择运算符号');

  for (const choice of OPERATOR_CHOICES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'op-btn';
    btn.dataset.op = choice.symbol;
    btn.disabled = session.stepSolved;
    btn.setAttribute('aria-pressed', session.selectedOperator === choice.symbol ? 'true' : 'false');

    const sym = document.createElement('span');
    sym.className = 'op-symbol';
    sym.textContent = choice.symbol;
    const sub = document.createElement('span');
    sub.className = 'op-sublabel';
    sub.textContent = choice.label;
    btn.appendChild(sym);
    btn.appendChild(sub);

    if (session.selectedOperator === choice.symbol) btn.classList.add('is-selected');
    const status = session.operatorFeedback[choice.symbol];
    if (status === 'correct') btn.classList.add('is-correct');
    if (status === 'wrong') btn.classList.add('is-wrong');

    btn.addEventListener('click', () => {
      if (session.stepSolved) return;
      session.selectedOperator = choice.symbol;
      session.operatorFeedback = {};
      showPracticeFeedback('');
      renderMaskUI();
    });

    opGrid.appendChild(btn);
  }
  slotContainer.appendChild(opGrid);

  for (const tpl of session.templateChoices) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'template-btn';
    btn.textContent = tpl;
    btn.dataset.template = tpl;
    btn.disabled = session.stepSolved;
    btn.setAttribute('aria-pressed', session.selectedTemplate === tpl ? 'true' : 'false');

    if (session.selectedTemplate === tpl) btn.classList.add('is-selected');
    const status = session.templateFeedback[tpl];
    if (status === 'correct') btn.classList.add('is-correct');
    if (status === 'wrong') btn.classList.add('is-wrong');

    btn.addEventListener('click', () => {
      if (session.stepSolved) return;
      session.selectedTemplate = tpl;
      session.templateFeedback = {};
      showPracticeFeedback('');
      renderMaskUI();
    });

    chipPool.appendChild(btn);
  }

  updateSelectionHint();
}

function renderInteractiveArea() {
  if (session.activePlayMode === 'mask') renderMaskUI();
  else if (session.activePlayMode === 'blocks') renderBlocksUI();
  else if (session.activePlayMode === 'bridge') renderBridgeUI();
  else renderDressUI();
}

function handleBridgeCandidateClick(cand) {
  const q = session.currentQuestion;
  if (!q || session.bridgePhase !== 'pick_bridge') return;

  if (cand.text === q.bridgeWord) {
    session.bridgeConnected = true;
    session.bridgeAnimateConnector = true;
    session.bridgePhase = 'step1';
    prepareBridgeStep(0);
    renderBridgeUI();
    updateSubmitAndResetButtons();
    showPracticeFeedback(
      `找到桥梁「${q.bridgeWord}」啦！上下两步已接通，先拼出第 1 步关系式！`,
      'ok'
    );
    return;
  }

  cand.state = 'wrong';
  recordWrongAttempt();
  renderBridgeUI();
  showPracticeFeedback(
    `「${cand.text}」不是中间桥梁哦！桥梁是题目没直接给出、必须先算出来的那个量。`,
    'warn'
  );
}

function handleChipClick(chipId) {
  if (session.stepSolved || session.bridgePhase === 'done' || isChipUsed(chipId)) return;
  session.selectedChipId = session.selectedChipId === chipId ? null : chipId;
  for (const item of session.slotItems) {
    if (item.kind === 'slot' && item.state === 'wrong') item.state = '';
  }
  showPracticeFeedback('');
  renderInteractiveArea();
}

function handleSlotClick(slotIndex) {
  if (session.stepSolved || (session.activePlayMode === 'blocks' && session.blocksPhase === 'choose_equation')) {
    return;
  }
  const target = session.slotItems.find((item) => item.kind === 'slot' && item.slotIndex === slotIndex);
  if (!target || target.locked) return;

  if (session.selectedChipId) {
    const chip = getChipById(session.selectedChipId);
    if (!chip) return;

    if (chip.kind !== target.slotKind) {
      showPracticeFeedback(
        chip.kind === 'op'
          ? '橙色符号块要放到中间的「符号」槽位里哦！'
          : '这个「符号」槽位只能放橙色运算符号（＋ − × ÷）哦！',
        'warn'
      );
      return;
    }

    for (const item of session.slotItems) {
      if (item.kind === 'slot' && item.chipId === session.selectedChipId) {
        item.chipId = null;
        item.state = '';
      }
    }
    target.chipId = session.selectedChipId;
    target.state = '';
    session.selectedChipId = null;
    showPracticeFeedback('');
    renderInteractiveArea();
    return;
  }

  if (target.chipId) {
    const removed = getChipById(target.chipId);
    target.chipId = null;
    target.state = '';
    renderInteractiveArea();
    if (removed) {
      showPracticeFeedback(`已把「${removed.text}」放回下方词块池。`, 'info');
    }
    return;
  }

  showPracticeFeedback(
    target.slotKind === 'op'
      ? '请先点击下方橙色的运算符号块，再点击这个「符号」槽位。'
      : '请先点击下方白色词块，再点击这个虚线槽位。',
    'warn'
  );
}

function collapseSketchDrawer() {
  els['sketch-panel'].hidden = true;
  els['btn-toggle-sketch'].setAttribute('aria-expanded', 'false');
  els['sketch-toggle-label'].textContent = '查看草图';
}

function expandSketchDrawer() {
  els['sketch-panel'].hidden = false;
  els['btn-toggle-sketch'].setAttribute('aria-expanded', 'true');
  els['sketch-toggle-label'].textContent = '收起草图';
  renderSketch();
}

function renderSketch() {
  const spec = session.currentQuestion?.visual || {};
  const masked = session.activePlayMode === 'mask' && !session.isPeeking;
  const levelLabel = session.mode === 'daily'
    ? '今日 5 分钟练习草图'
    : session.mode === 'wrong_focus'
      ? '错题回炉草图'
      : `第 ${session.levelId} 关 · ${LEVELS[session.levelId]?.name || ''}`;
  if (session.sketchController) {
    session.sketchController.update(spec, { levelLabel, masked });
  } else {
    session.sketchController = renderVisualizer(els['sketch-canvas-host'], spec, { levelLabel, masked });
  }
}

function updateTopBarTitle() {
  const entry = getCurrentQueueEntry();
  if (session.mode === 'wrong_focus') {
    const tagLabel = getErrorTagLabel(session.targetErrorTag);
    els['practice-level-title'].textContent = `错题回炉 · ${tagLabel}`;
    return;
  }
  if (session.mode === 'daily') {
    const modeName = entry?.isWrongFocus
      ? '易错回炉'
      : session.activePlayMode === 'mask'
        ? '遮数字'
        : session.activePlayMode === 'blocks'
          ? '拼积木'
          : session.activePlayMode === 'bridge'
            ? '找桥梁'
            : '穿衣服';
    els['practice-level-title'].textContent = `今日练习 · ${modeName}`;
    return;
  }
  els['practice-level-title'].textContent = `第 ${session.levelId} 关 · ${LEVELS[session.levelId]?.name || '训练'}`;
}

function updateStepBadge() {
  const entry = getCurrentQueueEntry();
  const q = session.currentQuestion;
  const step = getCurrentStep();
  if (!q) {
    els['step-badge'].hidden = true;
    return;
  }

  if (entry?.isWrongFocus && entry.focusTagLabel) {
    els['step-badge'].textContent = `易错回炉：${entry.focusTagLabel}`;
    els['step-badge'].hidden = false;
    return;
  }

  if (session.activePlayMode !== 'bridge' && q.steps.length > 1 && step) {
    const safeTitle = step.stepTitle.replace(/[（(][^）)]*[）)]/g, '').trim();
    els['step-badge'].textContent = safeTitle || `第 ${session.currentStepIndex + 1} 步`;
    els['step-badge'].hidden = false;
    return;
  }

  els['step-badge'].hidden = true;
  els['step-badge'].textContent = '';
}

function loadCurrentStep() {
  const q = session.currentQuestion;
  const step = getCurrentStep();
  if (!q || !step) return;

  updateStepBadge();
  hideAbstractFormula();

  if (session.activePlayMode === 'bridge') {
    prepareBridgeQuestion(q);
  } else {
    prepareStepState(q, step);
  }

  renderInteractiveArea();
  updateSubmitAndResetButtons();
}

function loadCurrentQuestion() {
  clearPeekTimers();
  stopSpeech();
  updateSpeakButtonUI(false);

  const entry = getCurrentQueueEntry();
  if (!entry) {
    showSessionComplete();
    return;
  }

  session.currentQuestion = entry.question;
  session.activePlayMode = entry.playMode;
  session.currentStepIndex = 0;
  session.hintLevel = 0;
  session.hadWrongOnCurrentQuestion = false;
  session.stepSolved = false;
  session.questionSolved = false;

  togglePracticeContentVisibility(false);
  updateTopBarTitle();
  renderProgressDots(session.currentIndex, session.queue.length, false);
  collapseSketchDrawer();
  showPracticeFeedback('');
  updateHintButtonUI();
  updatePeekButtonUI();
  renderStemText();
  renderSketch();
  loadCurrentStep();
}

function showSessionComplete() {
  clearPeekTimers();
  stopSpeech();
  updateSpeakButtonUI(false);

  const state = getState();
  togglePracticeContentVisibility(true);
  renderProgressDots(session.queue.length, session.queue.length, true);
  els['complete-correct'].textContent = `${session.roundCorrectCount}/${session.queue.length}`;
  els['complete-stars'].textContent = `+${session.roundStars}`;
  els['complete-streak'].textContent = `${state.streakDays}天`;
}

function showHome() {
  clearPeekTimers();
  stopSpeech();
  updateSpeakButtonUI(false);
  els['practice-pool-card'].classList.remove('is-equation-stage');
  els['view-practice'].hidden = true;
  els['view-home'].hidden = false;
  syncStoreUI(getState());
}

async function startPractice({ mode = 'level', levelId = 1, targetErrorTag = '' } = {}) {
  clearPeekTimers();
  stopSpeech();
  updateSpeakButtonUI(false);

  session.mode = mode;
  session.levelId = Number(levelId) || 1;
  session.targetErrorTag = targetErrorTag || '';
  session.currentIndex = 0;
  session.roundStars = 0;
  session.roundCorrectCount = 0;

  els['view-home'].hidden = true;
  els['view-practice'].hidden = false;
  togglePracticeContentVisibility(false);
  els['data-status-banner'].hidden = true;
  els['question-stem'].textContent = '正在读取题库…';
  els['slot-container'].innerHTML = '';
  els['chip-pool'].innerHTML = '';
  els['practice-pool-card'].classList.remove('is-equation-stage');
  showPracticeFeedback('');
  hideAbstractFormula();
  updateTopBarTitle();
  renderProgressDots(0, ROUND_SIZE, false);
  syncStoreUI(getState());

  await loadQuestions();

  if (session.questions.length === 0) {
    els['question-stem'].textContent = '暂无题目可展示。';
    els['data-status-banner'].textContent =
      session.datasetError || '未能读取题目数据，请通过本地静态服务器打开本页面。';
    els['data-status-banner'].hidden = false;
    session.currentQuestion = null;
    session.queue = [];
    return;
  }

  if (session.mode === 'wrong_focus' && !session.targetErrorTag) {
    session.targetErrorTag = getErrorTagStats()[0]?.tag || '';
  }

  session.queue = buildSessionQueue(session.mode, session.levelId, session.targetErrorTag);
  loadCurrentQuestion();
}

function handleSpeakClick() {
  const question = session.currentQuestion;
  if (!question) {
    showPracticeFeedback('当前还没有可朗读的题目。', 'warn');
    return;
  }
  if (!isSpeechSupported()) {
    updateSpeakButtonUI(false);
    showPracticeFeedback('当前浏览器不支持语音朗读，请直接阅读题目。', 'warn');
    return;
  }

  const textToRead = session.activePlayMode === 'mask' && !session.isPeeking
    ? question.maskedText
    : question.text;

  toggleSpeak(textToRead, {
    lang: 'zh-CN',
    rate: 0.9,
    onStart: () => updateSpeakButtonUI(true),
    onEnd: () => updateSpeakButtonUI(false),
    onError: (err) => {
      updateSpeakButtonUI(false);
      showPracticeFeedback(err?.message || '朗读暂时不可用，请直接阅读题目。', 'warn');
    }
  });
}

function handleToggleSketch() {
  const isExpanded = els['btn-toggle-sketch'].getAttribute('aria-expanded') === 'true';
  if (isExpanded) collapseSketchDrawer();
  else expandSketchDrawer();
}

function speakHintText(text) {
  if (!isSpeechSupported()) return;
  speak(text, {
    lang: 'zh-CN',
    rate: 0.9,
    onStart: () => updateSpeakButtonUI(true),
    onEnd: () => updateSpeakButtonUI(false),
    onError: () => updateSpeakButtonUI(false)
  });
}

function handleHint() {
  const question = session.currentQuestion;
  if (!question) {
    showPracticeFeedback('先加载题目后再查看提示哦。', 'warn');
    return;
  }

  if (session.hintLevel === 0) {
    session.hintLevel = 1;
    renderStemText();
    updateHintButtonUI();
    showPracticeFeedback('提示 1/3：已用黄色荧光笔标出关键词，再读一遍试试！', 'info');
    return;
  }

  if (session.hintLevel === 1) {
    session.hintLevel = 2;
    expandSketchDrawer();
    updateHintButtonUI();
    showPracticeFeedback('提示 2/3：已展开对应的线段/分组草图，看图找关系！', 'info');
    return;
  }

  session.hintLevel = 3;
  updateHintButtonUI();
  showPracticeFeedback(`提示 3/3：${question.hintText}`, 'info');
  speakHintText(question.hintText);
}

function handleResetSlots() {
  if (!session.currentQuestion || session.stepSolved) return;

  if (session.activePlayMode === 'mask') {
    session.selectedOperator = null;
    session.selectedTemplate = null;
    session.operatorFeedback = {};
    session.templateFeedback = {};
    renderMaskUI();
    showPracticeFeedback('已清空选择，请重新选出运算符号和关系式模板。', 'info');
    return;
  }

  if (session.activePlayMode === 'blocks' && session.blocksPhase === 'choose_equation') {
    session.selectedEquation = null;
    session.equationFeedback = {};
    renderBlocksUI();
    showPracticeFeedback('已清空算式选择，请重新选择正确的算式。', 'info');
    return;
  }

  if (session.activePlayMode === 'bridge' && session.bridgePhase === 'pick_bridge') {
    for (const c of session.bridgeCandidates) c.state = '';
    renderBridgeUI();
    showPracticeFeedback('请重新点选能连接两步的「中间量（桥梁）」。', 'info');
    return;
  }

  for (const item of session.slotItems) {
    if (item.kind === 'slot' && !item.locked) {
      item.chipId = null;
      item.state = '';
    }
  }
  session.selectedChipId = null;
  renderInteractiveArea();
  showPracticeFeedback('已清空当前槽位，可以重新摆放词块。', 'info');
}

function recordWrongAttempt() {
  const q = session.currentQuestion;
  if (!q) return;
  session.hadWrongOnCurrentQuestion = true;
  recordQuestionResult(q.id, {
    isCorrect: false,
    errorTags: [q.errorTag],
    starsEarned: 0
  });
}

function completeCurrentStep(showConcreteFormula = false, customSubText = '') {
  const q = session.currentQuestion;
  const step = getCurrentStep();
  if (!q || !step) return;

  session.stepSolved = true;
  revealAbstractFormula(step, showConcreteFormula, customSubText);

  const hasNextStep =
    session.activePlayMode !== 'bridge' &&
    session.currentStepIndex < q.steps.length - 1;

  if (hasNextStep) {
    renderInteractiveArea();
    updateSubmitAndResetButtons();
    showPracticeFeedback(
      `太棒了！第 1 步找到了桥梁，继续点击“进入第 ${session.currentStepIndex + 2} 步 →”！`,
      'ok'
    );
    return;
  }

  session.questionSolved = true;
  const starsEarned = session.hadWrongOnCurrentQuestion ? 1 : 2;
  recordQuestionResult(q.id, { isCorrect: true, starsEarned });
  recordPracticeActivity();

  session.roundStars += starsEarned;
  session.roundCorrectCount += 1;

  updatePeekButtonUI();
  renderInteractiveArea();
  renderProgressDots(session.currentIndex, session.queue.length, true);
  updateSubmitAndResetButtons();

  const praise = session.hadWrongOnCurrentQuestion
    ? `改对啦！获得 ${starsEarned} 颗星星！`
    : `一次全对！获得 ${starsEarned} 颗星星！`;
  showPracticeFeedback(
    `${praise} 数量关系：${step.abstractFormula}`,
    'ok'
  );
}

function getOperatorWrongMessage(errorTag, selectedOp) {
  if (errorTag === 'see_multiple_always_multiply' && selectedOp === '×') {
    return '先别急着“见倍就乘”！这道题已知较多的几倍数，求 1 份该用什么符号？';
  }
  if (errorTag === 'see_more_always_add' && selectedOp === '+') {
    return '先别急着“见多就加”！看清谁多谁少，求较少的数该用什么符号？';
  }
  if (errorTag === 'see_less_always_subtract' && selectedOp === '−') {
    return '先别急着“见少就减”！看清谁多谁少，求较大的数该用什么符号？';
  }
  if (errorTag === 'two_step_missing_bridge') {
    return '先想清楚这一步要求的是“中间桥梁量”还是最终结果，再核对符号和关系式！';
  }
  if (errorTag === 'shopping_relation_mix') {
    return '购物题先分清“单价、数量、总价”：求总价用乘法，求单价或数量用除法！';
  }
  if (errorTag === 'motion_relation_mix') {
    return '行程题先分清“速度、时间、路程”：求路程用乘法，求速度或时间用除法！';
  }
  if (errorTag === 'multiple_plus_minus_order') {
    return '几倍多几/少几要按顺序想：先乘出整倍份数，再加减多出或少了的零头！';
  }
  if (errorTag === 'unitary_step_confusion') {
    return '归一问题先想“1份是多少”（用除法），再乘需要求的份数！';
  }
  if (errorTag === 'total_regroup_confusion') {
    return '归总问题先想“总数/总钱数是多少”（用乘法），再按新标准用除法重新分！';
  }
  return '运算符号或词块位置不太对哦，红色框再检查一下，或点“提示”看草图！';
}

function evaluateTermAndOpSlots(step) {
  const slots = session.slotItems.filter((item) => item.kind === 'slot');
  const getVal = (item) => (item.locked ? item.placedText : getChipById(item.chipId)?.text || '');

  const missingCount = slots.filter((item) => !item.locked && !item.chipId).length;
  if (missingCount > 0) {
    return { ready: false, missingCount };
  }

  const term0 = slots[0];
  const opSlot = slots[1];
  const term1 = slots[2];
  const term2 = slots[3];

  const placed0 = getVal(term0);
  const placedOp = getVal(opSlot);
  const placed1 = getVal(term1);
  const placed2 = getVal(term2);

  const opCorrect = placedOp === step.operator;
  const resultCorrect = placed2 === term2.expected;
  const directTerms = placed0 === term0.expected && placed1 === term1.expected;
  const swappedTerms =
    COMMUTATIVE_OPS.has(step.operator) &&
    placed0 === term1.expected &&
    placed1 === term0.expected;

  if (opCorrect && resultCorrect && (directTerms || swappedTerms)) {
    for (const s of slots) {
      if (!s.locked) s.state = 'correct';
    }
    return { ready: true, isCorrect: true, placedOp };
  }

  if (!opSlot.locked) opSlot.state = opCorrect ? 'correct' : 'wrong';
  if (!term2.locked) term2.state = resultCorrect ? 'correct' : 'wrong';

  if (directTerms || swappedTerms) {
    if (!term0.locked) term0.state = 'correct';
    if (!term1.locked) term1.state = 'correct';
  } else {
    const t0Match = placed0 === term0.expected || (COMMUTATIVE_OPS.has(step.operator) && placed0 === term1.expected);
    const t1Match = placed1 === term1.expected || (COMMUTATIVE_OPS.has(step.operator) && placed1 === term0.expected);
    if (!term0.locked) term0.state = t0Match ? 'correct' : 'wrong';
    if (!term1.locked) term1.state = t1Match ? 'correct' : 'wrong';
  }

  const wrongCount = slots.filter((s) => s.state === 'wrong').length;
  return { ready: true, isCorrect: false, opCorrect, placedOp, wrongCount };
}

function gradeDress() {
  const slots = session.slotItems.filter((item) => item.kind === 'slot');
  const missingCount = slots.filter((item) => !item.chipId).length;
  if (missingCount > 0) {
    showPracticeFeedback(`还有 ${missingCount} 个空槽位没贴词块，贴满再点“确定”吧！`, 'warn');
    return;
  }

  const placed = slots.map((s) => getChipById(s.chipId)?.text || '');
  const expected = slots.map((s) => s.expected);
  const isCorrect = placed.every((val, idx) => val === expected[idx]);

  if (isCorrect) {
    for (const s of slots) s.state = 'correct';
    completeCurrentStep(false);
    return;
  }

  for (let i = 0; i < slots.length; i += 1) {
    slots[i].state = placed[i] === expected[i] ? 'correct' : 'wrong';
  }

  recordWrongAttempt();
  renderDressUI();

  const wrongCount = slots.filter((s) => s.state === 'wrong').length;
  showPracticeFeedback(
    `还有 ${wrongCount} 个词块贴错位置啦，红色框再检查一下（也可以点“提示”看关键词和草图）。`,
    'warn'
  );
}

function gradeBlocks() {
  const q = session.currentQuestion;
  const step = getCurrentStep();

  if (session.blocksPhase === 'choose_equation') {
    if (!session.selectedEquation) {
      showPracticeFeedback('请先点击下方 1 个算式，再点“确定”！', 'warn');
      return;
    }

    if (session.selectedEquation === step.equation) {
      session.equationFeedback = { [session.selectedEquation]: 'correct' };
      completeCurrentStep(false, `对应算式：${step.equation}`);
      return;
    }

    session.equationFeedback = { [session.selectedEquation]: 'wrong' };
    recordWrongAttempt();
    renderBlocksUI();
    showPracticeFeedback(
      `再对照一下绿色关系式「${step.formula.join(' ')}」，看看哪个算式的符号和意思一致！`,
      'warn'
    );
    return;
  }

  const result = evaluateTermAndOpSlots(step);
  if (!result.ready) {
    showPracticeFeedback(`还有 ${result.missingCount} 个槽位空着（别忘了橙色符号块），拼满再点“确定”吧！`, 'warn');
    return;
  }

  if (result.isCorrect) {
    session.blocksPhase = 'choose_equation';
    session.selectedChipId = null;
    revealAbstractFormula(step, false);
    renderBlocksUI();
    updateSubmitAndResetButtons();
    showPracticeFeedback(
      '关系式拼对啦！再从下方选出对应的正确算式就能拿到星星！',
      'ok'
    );
    return;
  }

  recordWrongAttempt();
  renderBlocksUI();

  const msg = !result.opCorrect
    ? getOperatorWrongMessage(q.errorTag, result.placedOp)
    : `还有 ${result.wrongCount} 个位置不太对哦，红色框再调整一下！`;
  showPracticeFeedback(msg, 'warn');
}

function gradeBridge() {
  const q = session.currentQuestion;
  if (session.bridgePhase === 'pick_bridge') {
    showPracticeFeedback('请先从下方词块中点选「中间量（桥梁）」，把上下两步接通哦！', 'warn');
    return;
  }
  if (session.bridgePhase === 'done') return;

  const step = getCurrentStep();
  const result = evaluateTermAndOpSlots(step);
  if (!result.ready) {
    showPracticeFeedback(`还有 ${result.missingCount} 个槽位没拼完，填满再点“确定”吧！`, 'warn');
    return;
  }

  if (result.isCorrect) {
    if (session.bridgePhase === 'step1') {
      session.bridgeStep1FormulaText = step.formula.join(' ');
      session.bridgePhase = 'step2';
      prepareBridgeStep(1);
      renderBridgeUI();
      updateSubmitAndResetButtons();
      showPracticeFeedback(
        `第 1 步完成（${step.equation}）！现在用桥梁「${q.bridgeWord}」完成第 2 步！`,
        'ok'
      );
      return;
    }

    session.bridgeStep2FormulaText = step.formula.join(' ');
    session.bridgePhase = 'done';
    completeCurrentStep(
      false,
      `算式：${q.steps[0].equation}  →  ${q.steps[1].equation}`
    );
    return;
  }

  recordWrongAttempt();
  renderBridgeUI();

  const msg = !result.opCorrect
    ? '这一步的运算符号不太对哦！想清楚是在合起来求总数、平均分，还是减去花掉的钱？'
    : `还有 ${result.wrongCount} 个位置不太对哦，红色框再检查一下！`;
  showPracticeFeedback(msg, 'warn');
}

function gradeMask() {
  const q = session.currentQuestion;
  const step = getCurrentStep();
  if (!session.selectedOperator || !session.selectedTemplate) {
    showPracticeFeedback('请先选好 1 个运算符号和 1 条关系式模板，再点“确定”！', 'warn');
    return;
  }

  const opCorrect = session.selectedOperator === step.operator;
  const tplCorrect = session.selectedTemplate === step.abstractFormula;

  if (opCorrect && tplCorrect) {
    session.operatorFeedback = { [session.selectedOperator]: 'correct' };
    session.templateFeedback = { [session.selectedTemplate]: 'correct' };
    completeCurrentStep(true);
    return;
  }

  session.operatorFeedback = { [session.selectedOperator]: opCorrect ? 'correct' : 'wrong' };
  session.templateFeedback = { [session.selectedTemplate]: tplCorrect ? 'correct' : 'wrong' };

  recordWrongAttempt();
  renderMaskUI();
  showPracticeFeedback(getOperatorWrongMessage(q.errorTag, session.selectedOperator), 'warn');
}

function handleSubmitAnswer() {
  const q = session.currentQuestion;
  if (!q) {
    showPracticeFeedback('当前还没有可检查的题目。', 'warn');
    return;
  }

  if (session.questionSolved) {
    if (session.currentIndex >= session.queue.length - 1) {
      showSessionComplete();
    } else {
      session.currentIndex += 1;
      loadCurrentQuestion();
    }
    return;
  }

  if (
    session.activePlayMode !== 'bridge' &&
    session.stepSolved &&
    session.currentStepIndex < q.steps.length - 1
  ) {
    session.currentStepIndex += 1;
    showPracticeFeedback('进入第 2 步！用刚才算出的“桥梁”解决最终问题。', 'info');
    loadCurrentStep();
    return;
  }

  if (session.activePlayMode === 'mask') gradeMask();
  else if (session.activePlayMode === 'blocks') gradeBlocks();
  else if (session.activePlayMode === 'bridge') gradeBridge();
  else gradeDress();
}

function handleExportJson() {
  const jsonText = exportBackup();
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = formatLocalDateFilename();
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  setParentFeedback('已导出进度备份 JSON 文件。');
}

function handleImportFileSelected(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    const result = importBackup(String(reader.result || ''));
    if (result.ok) setParentFeedback('进度备份导入成功，数据已更新！');
    else setParentFeedback(result.error || '导入失败，请检查文件格式。', true);
  };
  reader.onerror = () => {
    setParentFeedback('读取文件失败，请重新选择备份 JSON 文件。', true);
  };
  reader.readAsText(file, 'utf-8');
}

function bindEvents() {
  for (const btn of els.levelButtons) {
    btn.addEventListener('click', () => {
      const levelId = Number(btn.dataset.level) || 1;
      startPractice({ mode: 'level', levelId });
    });
  }

  els['btn-daily-practice'].addEventListener('click', () => {
    startPractice({ mode: 'daily', levelId: 1 });
  });

  els['btn-back-home'].addEventListener('click', showHome);
  els['btn-complete-home'].addEventListener('click', showHome);
  els['btn-play-again'].addEventListener('click', () => {
    const nextTag = session.mode === 'wrong_focus' ? (getErrorTagStats()[0]?.tag || session.targetErrorTag) : '';
    startPractice({ mode: session.mode, levelId: session.levelId, targetErrorTag: nextTag });
  });

  els['btn-peek-original'].addEventListener('click', handlePeekOriginal);
  els['btn-speak'].addEventListener('click', handleSpeakClick);
  els['btn-toggle-sketch'].addEventListener('click', handleToggleSketch);
  els['btn-hint'].addEventListener('click', handleHint);
  els['btn-reset-slots'].addEventListener('click', handleResetSlots);
  els['btn-submit-answer'].addEventListener('click', handleSubmitAnswer);

  els['btn-open-parent'].addEventListener('click', openParentModal);
  els['btn-close-parent'].addEventListener('click', () => closeParentModal(true));
  els['btn-practice-wrong'].addEventListener('click', () => {
    const stats = getErrorTagStats();
    if (stats.length === 0) return;
    closeParentModal(false);
    startPractice({ mode: 'wrong_focus', targetErrorTag: stats[0].tag });
  });

  els['modal-parent'].addEventListener('click', (event) => {
    if (event.target === els['modal-parent']) closeParentModal(true);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !els['modal-parent'].hidden) {
      closeParentModal(true);
    }
  });

  els['btn-export-json'].addEventListener('click', handleExportJson);
  els['btn-import-json'].addEventListener('click', () => {
    setParentFeedback('');
    els['input-import-json'].click();
  });
  els['input-import-json'].addEventListener('change', handleImportFileSelected);

  els['btn-reset-progress'].addEventListener('click', () => {
    setParentFeedback('');
    els['reset-confirm-bar'].hidden = false;
  });
  els['btn-cancel-reset'].addEventListener('click', () => {
    els['reset-confirm-bar'].hidden = true;
  });
  els['btn-confirm-reset'].addEventListener('click', () => {
    resetAll();
    els['reset-confirm-bar'].hidden = true;
    setParentFeedback('已重置全部学习进度。');
  });
}

function init() {
  cacheElements();
  bindEvents();
  subscribe(syncStoreUI);
  syncStoreUI(getState());
  loadQuestions();
}

init();
