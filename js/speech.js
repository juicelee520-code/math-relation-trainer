export const DEFAULT_SPEECH_OPTIONS = {
  lang: 'zh-CN',
  rate: 0.9,
  pitch: 1.0,
  volume: 1.0
};

let cachedChineseVoice = null;
let activeUtterance = null;
let speakingFlag = false;
let currentText = '';
let currentCallbacks = null;
let listenersBound = false;

export function isSpeechSupported() {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance === 'function'
  );
}

export function formatTextForSpeech(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/[■▲●□△○]/g, '某数')
    .replace(/_{2,}|＿{2,}/g, '括号')
    .replace(/×/g, ' 乘 ')
    .replace(/÷/g, ' 除以 ')
    .replace(/−/g, ' 减 ')
    .replace(/\s-\s/g, ' 减 ')
    .replace(/\+/g, ' 加 ')
    .replace(/=/g, ' 等于 ')
    .replace(/[“”"]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function pickChineseVoice() {
  if (!isSpeechSupported()) return null;
  try {
    const voices = window.speechSynthesis.getVoices() || [];
    if (!voices.length) return null;

    const exactZhCN = voices.find(
      (v) => v.lang && v.lang.toLowerCase() === 'zh-cn' && v.localService
    ) || voices.find((v) => v.lang && v.lang.toLowerCase() === 'zh-cn');

    if (exactZhCN) return exactZhCN;

    return voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('zh')) || null;
  } catch {
    return null;
  }
}

function refreshVoiceCache() {
  cachedChineseVoice = pickChineseVoice();
}

function bindLifecycleListeners() {
  if (listenersBound || typeof window === 'undefined') return;
  listenersBound = true;

  if (isSpeechSupported()) {
    try {
      refreshVoiceCache();
      if (typeof window.speechSynthesis.addEventListener === 'function') {
        window.speechSynthesis.addEventListener('voiceschanged', refreshVoiceCache);
      } else {
        window.speechSynthesis.onvoiceschanged = refreshVoiceCache;
      }
    } catch {
      // Ignore voice list errors in restricted environments.
    }
  }

  window.addEventListener('pagehide', () => stop());
  window.addEventListener('beforeunload', () => stop());
}

bindLifecycleListeners();

export function isSpeaking() {
  if (!isSpeechSupported()) return false;
  try {
    return Boolean(speakingFlag || window.speechSynthesis.speaking);
  } catch {
    return speakingFlag;
  }
}

export function stop() {
  const prevCallbacks = currentCallbacks;
  const wasSpeaking = speakingFlag;

  speakingFlag = false;
  currentText = '';
  currentCallbacks = null;
  activeUtterance = null;

  if (isSpeechSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore cancel errors during fallback or teardown.
    }
  }

  if (wasSpeaking && prevCallbacks?.onEnd) {
    try {
      prevCallbacks.onEnd({ canceled: true });
    } catch {
      // Ignore callback error.
    }
  }
}

export function speak(text, options = {}) {
  const {
    lang = DEFAULT_SPEECH_OPTIONS.lang,
    rate = DEFAULT_SPEECH_OPTIONS.rate,
    pitch = DEFAULT_SPEECH_OPTIONS.pitch,
    volume = DEFAULT_SPEECH_OPTIONS.volume,
    onStart,
    onEnd,
    onError
  } = options;

  if (!isSpeechSupported()) {
    onError?.({
      code: 'UNSUPPORTED',
      message: '当前浏览器不支持语音朗读，请直接看题。'
    });
    return false;
  }

  const spokenText = formatTextForSpeech(text);
  if (!spokenText) {
    onError?.({
      code: 'EMPTY_TEXT',
      message: '当前没有可朗读的题目文字。'
    });
    return false;
  }

  // Stop any previous speech before starting a new utterance.
  stop();

  try {
    if (!cachedChineseVoice) {
      refreshVoiceCache();
    }

    const utterance = new window.SpeechSynthesisUtterance(spokenText);
    utterance.lang = lang;
    utterance.rate = rate;
    utterance.pitch = pitch;
    utterance.volume = volume;
    if (cachedChineseVoice) {
      utterance.voice = cachedChineseVoice;
    }

    const callbacks = { onStart, onEnd, onError };
    activeUtterance = utterance;
    currentText = spokenText;
    currentCallbacks = callbacks;

    utterance.onstart = () => {
      if (activeUtterance !== utterance) return;
      speakingFlag = true;
      onStart?.();
    };

    utterance.onend = () => {
      if (activeUtterance !== utterance) return;
      speakingFlag = false;
      currentText = '';
      currentCallbacks = null;
      activeUtterance = null;
      onEnd?.({ canceled: false });
    };

    utterance.onerror = (event) => {
      if (activeUtterance !== utterance) return;
      const errCode = event?.error || 'SPEECH_ERROR';
      speakingFlag = false;
      currentText = '';
      currentCallbacks = null;
      activeUtterance = null;

      if (errCode === 'canceled' || errCode === 'interrupted') {
        onEnd?.({ canceled: true });
        return;
      }

      onError?.({
        code: errCode,
        message: '朗读未能启动，请检查设备音量或直接看题。'
      });
    };

    speakingFlag = true;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    speakingFlag = false;
    currentText = '';
    currentCallbacks = null;
    activeUtterance = null;
    onError?.({
      code: 'SPEECH_FAILED',
      message: '当前设备暂无法使用语音朗读，请直接看题。'
    });
    return false;
  }
}

export function toggleSpeak(text, options = {}) {
  const formatted = formatTextForSpeech(text);
  if (isSpeaking() && (!formatted || currentText === formatted)) {
    stop();
    return false;
  }
  return speak(text, options);
}
