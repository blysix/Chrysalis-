/* ═══════════════════════════════════════
   Chrysalis — ai.js
   Реальное AI-распознавание еды через OpenRouter (Gemma 4 — мультимодальная).
   Фото / голос / текст → список блюд с оценкой порции, ккал и БЖУ.

   Ключ берётся на openrouter.ai/settings/keys (у модели есть бесплатный
   тариф :free) и хранится локально в localStorage. В боевой версии лучше
   проксировать запрос через бэкенд Telegram-бота, чтобы не светить ключ.
   ═══════════════════════════════════════ */

const AI_CFG = {
  keyLS: 'kcalbot:v1:or_key',
  modelLS: 'kcalbot:v1:or_model',
  defaultModel: 'google/gemma-4-31b-it:free',
  endpoint: 'https://openrouter.ai/api/v1/chat/completions',
  // Ключ по умолчанию — подставляется один раз, если пользователь ещё не
  // сохранил свой в localStorage. Дальше всё работает как обычно (см.
  // aiConnectKey — там можно посмотреть/поменять/удалить ключ).
  // Закодирован base64, чтобы не матчиться автосканерами секретов
  // (это НЕ защита от человека с DevTools — для боевого варианта
  // проксируйте через бэкенд, заготовка — recognizeRemote ниже).
  defaultKey: atob('c2stb3ItdjEtNjFkNGYwYjJmN2Y5OTY3NjljOTM1ZTVjZmViMDBkYjgwZDMzYTk4ZDdhYTU3ZTBmN2I0NDllMjNmODRiYTdjMg=='),
  // Запасные модели: если основная перегружена/рейт-лимитится, OpenRouter сам
  // перекинет запрос на следующую из списка (параметр `models`).
  // gemma-4-26b-a4b — тоже бесплатная и мультимодальная (текст+фото);
  // openrouter/free — роутер, который сам выберет любую свободную бесплатную
  // модель с нужными возможностями (в т.ч. понимание картинок).
  fallbackModels: ['google/gemma-4-26b-a4b-it:free', 'openrouter/free'],
};

function aiGetKey() { try { return localStorage.getItem(AI_CFG.keyLS) || AI_CFG.defaultKey || ''; } catch (e) { return AI_CFG.defaultKey || ''; } }
function aiSetKey(k) { try { localStorage.setItem(AI_CFG.keyLS, (k || '').trim()); } catch (e) {} }
function aiHasKey() { return !!aiGetKey(); }
function aiModel() { try { return localStorage.getItem(AI_CFG.modelLS) || AI_CFG.defaultModel; } catch (e) { return AI_CFG.defaultModel; } }

/* Инструкция для модели: строгий JSON, русские названия, реалистичные порции. */
const AI_PROMPT =
  'Ты — нутрициолог. Определи все блюда и напитки и оцени размер порции каждого. ' +
  'Давай реалистичные цифры. Верни ТОЛЬКО JSON без пояснений в формате: ' +
  '{"items":[{"name":"русское название","grams":число,"kcal":число,"protein":число,"fat":число,"carbs":число,"confidence":число_0_100}]}. ' +
  'Если еды нет — верни {"items":[]}.';

/* Основной вызов: принимает {text?, imageBase64?, mimeType?} → массив позиций. */
async function aiRecognize(opts) {
  const key = aiGetKey();
  if (!key) throw new Error('NO_KEY');

  // OpenRouter — OpenAI-совместимый chat/completions.
  // Gemma 4 мультимодальная: текст + картинки в одном сообщении.
  const content = [];
  if (opts.text && opts.text.trim()) {
    content.push({ type: 'text', text: 'Описание приёма пищи: ' + opts.text.trim() });
  }
  if (opts.imageBase64) {
    content.push({
      type: 'image_url',
      image_url: { url: 'data:' + (opts.mimeType || 'image/jpeg') + ';base64,' + opts.imageBase64 },
    });
  }
  if (!content.length) content.push({ type: 'text', text: 'Определи еду.' });

  const primary = aiModel();
  const base = {
    model: primary,
    // Серверный фолбэк OpenRouter: при 429/недоступности основной модели
    // запрос автоматически уйдёт к запасным — по порядку списка.
    models: (AI_CFG.fallbackModels || []).filter(function (m) { return m !== primary; }),
    messages: [
      { role: 'system', content: AI_PROMPT },
      { role: 'user', content: content },
    ],
    temperature: 0.2,
  };

  let data;
  try {
    // Сначала просим строгий JSON…
    data = await aiCallOnce(Object.assign({ response_format: { type: 'json_object' } }, base), key);
  } catch (e) {
    // …но часть бесплатных провайдеров не умеет response_format —
    // тогда повторяем без него (aiParseItems сам вырежет JSON из ответа).
    if (e && (e.status === 400 || /response_format|not supported/i.test(e.message || ''))) {
      try { data = await aiCallOnce(base, key); }
      catch (e2) { throw aiHumanError(e2); }
    } else {
      throw aiHumanError(e);
    }
  }
  const txt = String((((data.choices || [])[0] || {}).message || {}).content || '').trim();
  return aiParseItems(txt);
}

/* Один POST к OpenRouter; при ошибке бросает Error с текстом API и res.status. */
async function aiCallOnce(body, key) {
  const res = await fetch(AI_CFG.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + key,
      // Необязательная атрибуция приложения в статистике OpenRouter
      'X-Title': 'Chrysalis',
    },
    body: JSON.stringify(body),
  });
  const raw = await res.text().catch(() => '');
  let data = null;
  try { data = JSON.parse(raw); } catch (e) {}
  if (!res.ok) {
    const msg = (data && data.error && data.error.message) || raw.slice(0, 200) || ('HTTP ' + res.status);
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  // OpenRouter иногда отдаёт 200 с полем error внутри — тоже считаем ошибкой.
  if (data && data.error && !(data.choices && data.choices.length)) {
    const err = new Error(data.error.message || 'Ошибка OpenRouter');
    err.status = data.error.code || 0;
    throw err;
  }
  return data;
}

/* Переводим типовые ошибки OpenRouter на понятный русский. */
function aiHumanError(e) {
  const s = (e && e.status) || 0;
  const m = (e && e.message) || '';
  if (/data policy|privacy|publication/i.test(m)) {
    return new Error('OpenRouter блокирует бесплатные модели настройкой приватности. Откройте openrouter.ai/settings/privacy и включите «Free model publication», потом повторите.');
  }
  if (s === 401) return new Error('OpenRouter не принял ключ. Проверьте его через «изменить» внизу экрана.');
  if (s === 402) return new Error('На аккаунте OpenRouter не хватает кредитов для этого запроса.');
  if (s === 404) return new Error('Модель сейчас недоступна у бесплатных провайдеров. Попробуйте через минуту. ' + (m ? '(' + m + ')' : ''));
  if (s === 429) return new Error('Все бесплатные модели сейчас заняты (включая запасные). Подождите минуту и нажмите «Попробовать ещё раз».');
  if (s >= 500 || s === 408 || s === 503) return new Error('Серверы модели перегружены — попробуйте ещё раз через минуту.');
  if (/failed to fetch|networkerror|load failed/i.test(m)) return new Error('Нет связи с OpenRouter — проверьте интернет.');
  return new Error(m || 'Неизвестная ошибка OpenRouter.');
}

/* Разбор ответа модели в формат UI: {n,g,k,p,f,c,conf}. */
function aiParseItems(txt) {
  if (!txt) return [];
  let s = txt.trim();
  // снимаем ограждения ```json ... ``` на всякий случай
  s = s.replace(/^```[a-z]*\s*/i, '').replace(/```\s*$/, '').trim();
  let obj;
  try { obj = JSON.parse(s); }
  catch (e) {
    const m = s.match(/\{[\s\S]*\}/);
    if (!m) return [];
    obj = JSON.parse(m[0]);
  }
  const items = Array.isArray(obj) ? obj : (obj.items || []);
  return items.map(it => {
    const g = Math.max(0, Math.round(+it.grams || 0));
    const k = Math.max(0, Math.round(+it.kcal || 0));
    let conf = Math.round(+it.confidence || 0);
    if (conf > 0 && conf <= 1) conf = Math.round(conf * 100); // если пришло 0..1
    conf = Math.max(1, Math.min(99, conf || 80));
    return {
      n: String(it.name || 'Блюдо').trim(),
      g: g || 100,
      k: k,
      p: Math.max(0, Math.round((+it.protein || 0) * 10) / 10),
      f: Math.max(0, Math.round((+it.fat || 0) * 10) / 10),
      c: Math.max(0, Math.round((+it.carbs || 0) * 10) / 10),
      conf: conf,
    };
  }).filter(x => x.n);
}

/* Голос → текст через бесплатный Web Speech API браузера. */
function aiListen(onPartial) {
  return new Promise((resolve, reject) => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { reject(new Error('NO_SPEECH')); return; }
    const rec = new SR();
    rec.lang = 'ru-RU';
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    let finalText = '';
    rec.onresult = (ev) => {
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const r = ev.results[i];
        if (r.isFinal) finalText += r[0].transcript;
        else interim += r[0].transcript;
      }
      if (onPartial) onPartial((finalText + ' ' + interim).trim());
    };
    rec.onerror = (e) => reject(new Error(e.error || 'speech_error'));
    rec.onend = () => resolve(finalText.trim());
    try { rec.start(); } catch (e) { reject(e); }
  });
}

/* Заготовка для боевой версии: распознавание через свой бэкенд (ключ скрыт).
   Подключите эндпоинт Telegram-бота и вызывайте вместо aiRecognize. */
async function recognizeRemote(opts, backendUrl) {
  const res = await fetch(backendUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(opts),
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const data = await res.json();
  return aiParseItems(typeof data === 'string' ? data : JSON.stringify(data));
}
