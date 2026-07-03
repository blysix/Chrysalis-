/* ═══════════════════════════════════════
   Chrysalis — barcode.js
   Реальный сканер штрих-кодов + поиск в Open Food Facts.
   API бесплатный, без ключа: world.openfoodfacts.org
   Скан — через встроенный BarcodeDetector (Chrome/Android/Telegram),
   с откатом на ручной ввод, если сканер не поддерживается.
   ═══════════════════════════════════════ */

const OFF_CFG = {
  api: 'https://world.openfoodfacts.org/api/v2/product/',
  fields: 'product_name,product_name_ru,generic_name_ru,brands,nutriments',
};

let _bcStream = null;
let _bcActive = false;
let _bcRAF = 0;

function _bcRound1(v) { v = +v; return isFinite(v) ? Math.round(v * 10) / 10 : 0; }

/* Поиск продукта по штрих-коду → объект еды или null. */
async function offLookup(code) {
  code = String(code).replace(/\D/g, '');
  if (!code) return null;
  const url = OFF_CFG.api + encodeURIComponent(code) + '.json?fields=' + OFF_CFG.fields;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const data = await res.json();
  if (!data || data.status === 0 || !data.product) return null;
  const p = data.product;
  const nut = p.nutriments || {};
  const name = (p.product_name_ru || p.generic_name_ru || p.product_name || '').trim();
  if (!name) return null;
  let kcal = nut['energy-kcal_100g'];
  if (kcal == null) kcal = nut['energy-kcal'];
  return {
    n: name,
    b: ((p.brands || 'Open Food Facts').split(',')[0] || '').trim() || 'Open Food Facts',
    k: Math.max(0, Math.round(+kcal || 0)),
    p: _bcRound1(nut.proteins_100g),
    f: _bcRound1(nut.fat_100g),
    c: _bcRound1(nut.carbohydrates_100g),
    src: 'off',
    code: code,
  };
}

/* Добавляет/обновляет продукт в FOODS и возвращает его индекс. */
function addOffFood(food) {
  const i = FOODS.findIndex(f =>
    (food.code && f.code === food.code) ||
    f.n.toLowerCase() === food.n.toLowerCase());
  if (i >= 0) {
    FOODS[i] = Object.assign({}, FOODS[i], food, { fav: FOODS[i].fav, recent: true });
    return i;
  }
  food.recent = true;
  FOODS.unshift(food);
  return 0;
}

/* Точка входа: сначала пробуем нативный сканер, иначе — ручной ввод. */
async function scanBarcode() {
  const hasDetector = ('BarcodeDetector' in window);
  const hasCam = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  if (!hasDetector || !hasCam) return manualBarcode();

  let formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'];
  try {
    const sup = await window.BarcodeDetector.getSupportedFormats();
    const f = formats.filter(x => sup.includes(x));
    formats = f.length ? f : sup;
  } catch (e) {}

  let detector;
  try { detector = new window.BarcodeDetector({ formats: formats }); }
  catch (e) { return manualBarcode(); }

  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
  } catch (e) {
    toast('Нет доступа к камере — введите код вручную');
    return manualBarcode();
  }
  openScanOverlay(stream, detector);
}

function openScanOverlay(stream, detector) {
  const ov = document.createElement('div');
  ov.className = 'bc-overlay';
  ov.id = 'bcOverlay';
  ov.innerHTML =
    '<div class="bc-frame"><video id="bcVideo" playsinline autoplay muted></video><div class="bc-laser"></div></div>' +
    '<div class="bc-hint">Наведите камеру на штрих-код</div>' +
    '<div class="bc-btns">' +
      '<button class="bc-cancel" onclick="closeScanOverlay()">Отмена</button>' +
      '<button class="bc-manual" onclick="closeScanOverlay();manualBarcode()">Ввести вручную</button>' +
    '</div>';
  document.body.appendChild(ov);

  const v = document.getElementById('bcVideo');
  v.srcObject = stream;
  _bcStream = stream;
  _bcActive = true;

  const tick = async () => {
    if (!_bcActive) return;
    try {
      const codes = await detector.detect(v);
      if (codes && codes.length) {
        const code = codes[0].rawValue;
        closeScanOverlay();
        handleBarcode(code);
        return;
      }
    } catch (e) {}
    _bcRAF = requestAnimationFrame(tick);
  };
  v.onloadedmetadata = () => {
    v.play().catch(() => {});
    _bcRAF = requestAnimationFrame(tick);
  };
}

function closeScanOverlay() {
  _bcActive = false;
  if (_bcRAF) cancelAnimationFrame(_bcRAF);
  _bcRAF = 0;
  if (_bcStream) { _bcStream.getTracks().forEach(t => t.stop()); _bcStream = null; }
  const ov = document.getElementById('bcOverlay');
  if (ov) ov.remove();
}

function manualBarcode() {
  if (document.getElementById('bcModal')) return;
  const ov = document.createElement('div');
  ov.className = 'sk-overlay';
  ov.id = 'bcModal';
  ov.onclick = e => { if (e.target === ov) closeBcModal(); };
  ov.innerHTML =
    '<div class="sk-card wg-card" role="dialog" aria-label="Штрих-код">' +
      '<button class="wm-x sk-x" onclick="closeBcModal()" aria-label="Закрыть"><svg class="icon sm"><use href="#i-x"/></svg></button>' +
      '<div class="wg-m-title">Штрих-код</div>' +
      '<div class="wg-m-sub">Цифры под кодом на упаковке (EAN-8/13)</div>' +
      '<input id="bcInput" class="bc-input" type="text" inputmode="numeric" placeholder="4600000000000" onkeydown="if(event.key===\'Enter\')submitBcModal()">' +
      '<button class="wg-save" onclick="submitBcModal()">Найти продукт</button>' +
    '</div>';
  (document.querySelector('.phone') || document.body).appendChild(ov);
  requestAnimationFrame(() => {
    ov.classList.add('show');
    const i = document.getElementById('bcInput');
    if (i) i.focus();
  });
}

function closeBcModal() {
  const ov = document.getElementById('bcModal');
  if (!ov) return;
  ov.classList.remove('show');
  setTimeout(() => ov.remove(), 180);
}

function submitBcModal() {
  const i = document.getElementById('bcInput');
  const code = String((i && i.value) || '').replace(/\D/g, '');
  if (code.length < 8) { toast('Введите 8–13 цифр штрих-кода'); return; }
  closeBcModal();
  handleBarcode(code);
}

async function handleBarcode(code) {
  toast('Поиск по штрих-коду…');
  try {
    let food = await offLookup(code);
    // Фолбэк: база DietaGram (150k+ штрихкодов, много СНГ-товаров)
    if (!food && typeof dgHasKey === 'function' && dgHasKey()) {
      try { food = await dgBarcode(code); } catch (e) {}
    }
    if (!food) { toast('Продукт не найден в базах'); return; }
    if (!food.k) toast('Найдено: ' + food.n + ' · нет данных о калорийности');
    const idx = addOffFood(food);
    openPortion(idx);
  } catch (e) {
    toast('Не удалось получить данные — проверьте сеть');
  }
}

/* ─── Текстовый поиск в Open Food Facts ───
   Fallback, когда локальная база не знает продукт (упаковки, бренды). */
function _offMapProduct(p) {
  const nut = p.nutriments || {};
  const name = (p.product_name_ru || p.generic_name_ru || p.product_name || '').trim();
  let kcal = nut['energy-kcal_100g'];
  if (kcal == null) kcal = nut['energy-kcal'];
  if (!name || kcal == null) return null;
  return {
    n: name,
    b: ((p.brands || 'Open Food Facts').split(',')[0] || '').trim() || 'Open Food Facts',
    k: Math.max(0, Math.round(+kcal || 0)),
    p: _bcRound1(nut.proteins_100g),
    f: _bcRound1(nut.fat_100g),
    c: _bcRound1(nut.carbohydrates_100g),
    src: 'off',
    code: p.code ? String(p.code) : undefined,
  };
}

async function _offFetchJson(url) {
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

/* Цепочка эндпоинтов: новый поисковый API (лучше понимает кириллицу) →
   русская локаль ru.openfoodfacts.org → мировая база. */
async function offSearch(query) {
  const enc = encodeURIComponent(query);
  const fields = 'code,product_name,product_name_ru,generic_name_ru,brands,nutriments';
  const legacy = '/cgi/search.pl?action=process&json=1&search_simple=1&page_size=10&fields=' + fields + '&search_terms=' + enc;
  const endpoints = [
    'https://search.openfoodfacts.org/search?q=' + enc + '&page_size=10&langs=ru,en',
    'https://ru.openfoodfacts.org' + legacy,
    'https://world.openfoodfacts.org' + legacy,
  ];
  let anySuccess = false, lastErr = null;
  for (let i = 0; i < endpoints.length; i++) {
    try {
      const data = await _offFetchJson(endpoints[i]);
      anySuccess = true;
      const items = (data.hits || data.products || []).map(_offMapProduct).filter(Boolean);
      if (items.length) return items;
    } catch (e) { lastErr = e; }
  }
  if (!anySuccess && lastErr) throw lastErr;
  return [];
}

let _offBusy = false;
async function searchOff() {
  const q = curQuery.trim();
  if (q.length < 3 || _offBusy) return;
  _offBusy = true;
  const btn = document.getElementById('offSearchBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Ищем в Open Food Facts…'; }
  try {
    const found = await offSearch(q);
    if (!found.length) {
      toast('В Open Food Facts ничего не нашлось');
    } else {
      found.forEach(function (f) { f._justFound = true; addOffFood(f); });
      toast('Найдено в Open Food Facts: ' + found.length);
    }
  } catch (e) {
    toast('Open Food Facts недоступен — проверьте сеть');
  } finally {
    _offBusy = false;
    renderFoods();
  }
}
