export const STORAGE_KEY = 'math_relation_trainer_v1';

export const ERROR_TAG_LABELS = {
  see_multiple_always_multiply: '见倍就乘易错',
  multiple_direction_mix: '倍数正逆向混淆',
  see_more_always_add: '见多就加易错',
  see_less_always_subtract: '见少就减易错',
  two_step_missing_bridge: '两步中间量缺失',
  shopping_relation_mix: '购物单价数量总价混淆',
  motion_relation_mix: '行程速度时间路程混淆',
  multiple_plus_minus_order: '几倍多几少几步序易错',
  unitary_step_confusion: '归一问题未先求1份',
  total_regroup_confusion: '归总问题未先求总量',
  unit_vs_total: '每份数与总数混淆',
  add_sub_reverse: '加减关系弄反',
  mul_div_confusion: '乘除关系混淆',
  missing_bridge: '两步题漏找桥梁（中间量）',
  part_whole_mix: '部分与整体混淆',
  compare_more_less: '比多比少关系弄错',
  keyword_guessing: '看关键词瞎猜算式',
  unit_mismatch: '数量单位不匹配'
};

const listeners = new Set();
let memoryFallback = null;
let cachedState = null;

function cloneState(state) {
  return {
    schemaVersion: state.schemaVersion,
    totalStars: state.totalStars,
    streakDays: state.streakDays,
    lastPracticeDate: state.lastPracticeDate,
    dailyCompleted: state.dailyCompleted,
    questions: Object.fromEntries(
      Object.entries(state.questions || {}).map(([id, entry]) => [id, { ...entry }])
    ),
    errorTags: { ...(state.errorTags || {}) },
    updatedAt: state.updatedAt
  };
}

function getStorage() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      const testKey = `${STORAGE_KEY}__probe`;
      globalThis.localStorage.setItem(testKey, '1');
      globalThis.localStorage.removeItem(testKey);
      return globalThis.localStorage;
    }
  } catch {
    // Fallback to in-memory storage when localStorage is unavailable or blocked.
  }
  return null;
}

function toNonNegativeInt(value, fallback = 0) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) {
    return fallback;
  }
  return Math.floor(num);
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function formatLocalDate(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) {
    return formatLocalDate(new Date());
  }
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseLocalDateString(dateStr) {
  if (typeof dateStr !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return Date.UTC(year, month - 1, day);
}

function diffDays(earlierDateStr, laterDateStr) {
  const a = parseLocalDateString(earlierDateStr);
  const b = parseLocalDateString(laterDateStr);
  if (a === null || b === null) return null;
  return Math.round((b - a) / 86400000);
}

export function createDefaultState() {
  return {
    schemaVersion: 1,
    totalStars: 0,
    streakDays: 0,
    lastPracticeDate: null,
    dailyCompleted: 0,
    questions: {},
    errorTags: {},
    updatedAt: null
  };
}

export function getErrorTagLabel(tag) {
  if (typeof tag !== 'string' || !tag.trim()) {
    return '未分类错题';
  }
  return ERROR_TAG_LABELS[tag] || tag;
}

function sanitizeQuestionEntry(entry) {
  if (!isPlainObject(entry)) return null;
  const allowedStatuses = new Set(['unseen', 'attempted', 'correct', 'wrong', 'mastered']);
  const status = allowedStatuses.has(entry.status) ? entry.status : 'attempted';
  return {
    status,
    attempts: toNonNegativeInt(entry.attempts, 0),
    correctCount: toNonNegativeInt(entry.correctCount, 0),
    wrongCount: toNonNegativeInt(entry.wrongCount, 0),
    starsEarned: toNonNegativeInt(entry.starsEarned, 0),
    lastAnsweredAt: typeof entry.lastAnsweredAt === 'string' ? entry.lastAnsweredAt : null
  };
}

function sanitizeState(raw) {
  const base = createDefaultState();
  if (!isPlainObject(raw)) {
    return base;
  }

  base.schemaVersion = 1;
  base.totalStars = toNonNegativeInt(raw.totalStars, 0);
  base.streakDays = toNonNegativeInt(raw.streakDays, 0);
  base.lastPracticeDate =
    typeof raw.lastPracticeDate === 'string' && parseLocalDateString(raw.lastPracticeDate) !== null
      ? raw.lastPracticeDate.trim()
      : null;
  base.dailyCompleted = toNonNegativeInt(raw.dailyCompleted, 0);
  base.updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : null;

  if (isPlainObject(raw.questions)) {
    for (const [questionId, entry] of Object.entries(raw.questions)) {
      if (!questionId) continue;
      const sanitized = sanitizeQuestionEntry(entry);
      if (sanitized) {
        base.questions[questionId] = sanitized;
      }
    }
  }

  if (isPlainObject(raw.errorTags)) {
    for (const [tag, count] of Object.entries(raw.errorTags)) {
      if (!tag) continue;
      const n = toNonNegativeInt(count, 0);
      if (n > 0) {
        base.errorTags[tag] = n;
      }
    }
  }

  return base;
}

function loadStateFromStorage() {
  const storage = getStorage();
  if (!storage) {
    return memoryFallback ? cloneState(memoryFallback) : createDefaultState();
  }
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) {
      return createDefaultState();
    }
    const parsed = JSON.parse(raw);
    return sanitizeState(parsed);
  } catch {
    return createDefaultState();
  }
}

function saveState(nextState) {
  nextState.updatedAt = new Date().toISOString();
  cachedState = cloneState(nextState);
  memoryFallback = cloneState(nextState);

  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(cachedState));
    } catch {
      // Keep in-memory state if quota exceeded or storage fails.
    }
  }

  const snapshot = cloneState(cachedState);
  for (const listener of listeners) {
    try {
      listener(snapshot);
    } catch {
      // Prevent one subscriber error from breaking other listeners.
    }
  }
  return snapshot;
}

function ensureLoaded() {
  if (!cachedState) {
    cachedState = loadStateFromStorage();
    memoryFallback = cloneState(cachedState);
  }
  return cachedState;
}

export function getState() {
  return cloneState(ensureLoaded());
}

export function subscribe(listener) {
  if (typeof listener !== 'function') {
    return () => {};
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function addStars(delta) {
  const amount = Math.floor(Number(delta) || 0);
  const next = getState();
  next.totalStars = Math.max(0, next.totalStars + amount);
  return saveState(next);
}

export function recordPracticeActivity(date = new Date()) {
  const next = getState();
  const today = formatLocalDate(date);

  if (!next.lastPracticeDate) {
    next.streakDays = 1;
    next.dailyCompleted = 1;
  } else {
    const gap = diffDays(next.lastPracticeDate, today);
    if (gap === 0) {
      next.streakDays = Math.max(1, next.streakDays);
      next.dailyCompleted += 1;
    } else if (gap === 1) {
      next.streakDays = Math.max(1, next.streakDays + 1);
      next.dailyCompleted = 1;
    } else if (gap !== null && gap > 1) {
      next.streakDays = 1;
      next.dailyCompleted = 1;
    }
  }

  if (!next.lastPracticeDate || (diffDays(next.lastPracticeDate, today) ?? 0) >= 0) {
    next.lastPracticeDate = today;
  }

  return saveState(next);
}

export function getQuestionState(questionId) {
  if (!questionId) {
    return {
      status: 'unseen',
      attempts: 0,
      correctCount: 0,
      wrongCount: 0,
      starsEarned: 0,
      lastAnsweredAt: null
    };
  }
  const current = ensureLoaded();
  const found = current.questions[questionId];
  return found
    ? { ...found }
    : {
        status: 'unseen',
        attempts: 0,
        correctCount: 0,
        wrongCount: 0,
        starsEarned: 0,
        lastAnsweredAt: null
      };
}

export function updateQuestionState(questionId, patch = {}) {
  if (!questionId) return getState();
  const next = getState();
  const existing = getQuestionState(questionId);
  const merged = sanitizeQuestionEntry({
    ...existing,
    ...patch
  });
  next.questions[questionId] = merged;
  return saveState(next);
}

export function recordQuestionResult(questionId, { isCorrect = false, errorTags = [], starsEarned = 0 } = {}) {
  if (!questionId) return getState();
  const next = getState();
  const prev = next.questions[questionId] || {
    status: 'unseen',
    attempts: 0,
    correctCount: 0,
    wrongCount: 0,
    starsEarned: 0,
    lastAnsweredAt: null
  };

  const earned = toNonNegativeInt(starsEarned, 0);
  const updatedEntry = {
    status: isCorrect ? 'correct' : 'wrong',
    attempts: toNonNegativeInt(prev.attempts, 0) + 1,
    correctCount: toNonNegativeInt(prev.correctCount, 0) + (isCorrect ? 1 : 0),
    wrongCount: toNonNegativeInt(prev.wrongCount, 0) + (isCorrect ? 0 : 1),
    starsEarned: toNonNegativeInt(prev.starsEarned, 0) + earned,
    lastAnsweredAt: new Date().toISOString()
  };

  next.questions[questionId] = updatedEntry;
  if (earned > 0) {
    next.totalStars = Math.max(0, next.totalStars + earned);
  }

  if (!isCorrect && Array.isArray(errorTags)) {
    for (const tag of errorTags) {
      if (typeof tag === 'string' && tag.trim()) {
        const cleanTag = tag.trim();
        next.errorTags[cleanTag] = toNonNegativeInt(next.errorTags[cleanTag], 0) + 1;
      }
    }
  }

  return saveState(next);
}

export function incrementErrorTag(tag, delta = 1) {
  if (typeof tag !== 'string' || !tag.trim()) return getState();
  const cleanTag = tag.trim();
  const next = getState();
  const currentCount = toNonNegativeInt(next.errorTags[cleanTag], 0);
  const updatedCount = Math.max(0, currentCount + Math.floor(Number(delta) || 0));
  if (updatedCount > 0) {
    next.errorTags[cleanTag] = updatedCount;
  } else {
    delete next.errorTags[cleanTag];
  }
  return saveState(next);
}

export function getErrorTagStats() {
  const current = ensureLoaded();
  return Object.entries(current.errorTags || {})
    .filter(([, count]) => Number(count) > 0)
    .map(([tag, count]) => ({
      tag,
      label: getErrorTagLabel(tag),
      count: toNonNegativeInt(count, 0)
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'zh-CN'));
}

export function exportBackup() {
  const payload = {
    app: 'math-relation-trainer',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    data: getState()
  };
  return JSON.stringify(payload, null, 2);
}

export function importBackup(jsonString) {
  if (typeof jsonString !== 'string' || !jsonString.trim()) {
    return { ok: false, error: '文件内容为空，请选择有效的备份 JSON 文件。' };
  }

  let parsed;
  try {
    parsed = JSON.parse(jsonString);
  } catch {
    return { ok: false, error: 'JSON 格式不正确，无法解析该备份文件。' };
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: '备份数据结构无效，需要 JSON 对象。' };
  }

  const candidate = isPlainObject(parsed.data) ? parsed.data : parsed;
  const recognizedKeys = ['totalStars', 'streakDays', 'questions', 'errorTags', 'lastPracticeDate', 'dailyCompleted'];
  const hasRecognizedKey = recognizedKeys.some((key) => Object.prototype.hasOwnProperty.call(candidate, key));

  if (!hasRecognizedKey) {
    return { ok: false, error: '未识别到进度字段，请确认这是本应用的备份文件。' };
  }

  const sanitized = sanitizeState(candidate);
  const saved = saveState(sanitized);
  return { ok: true, state: saved };
}

export function resetAll() {
  return saveState(createDefaultState());
}
