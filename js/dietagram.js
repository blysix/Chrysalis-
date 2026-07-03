/* ═══════════════════════════════════════════════
   Chrysalis — dietagram.js
   Поиск продуктов через DietaGram API (rapidapi.com/bulat.yauheni/api/dietagram).
   Русскоязычная база с СНГ-продуктами и 150k+ штрихкодов.
   Ключ берётся бесплатно на rapidapi.com (тариф FREE) и хранится локально,
   как и AI-ключ. В боевой версии лучше проксировать через бэкенд бота.
   ═══════════════════════════════════════════════ */

const DG_CFG = {
  keyLS: 'kcalbot:v1:dg_key',
  host: 'dietagram.p.rapidapi.com',
};

function dgGetKey() { try { return localStorage.getItem(DG_CFG.keyLS) || ''; } catch (e) { return ''; } }
function dgSetKey(k) { try { localStorage.setItem(DG_CFG.keyLS, (k || '').trim()); } catch (e) {} }
function dgHasKey() { return !!dgGetKey(); }

function dgConnectKey() {
  const k = prompt('Вставьте бесплатный ключ RapidAPI для базы DietaGram.\nПолучить: rapidapi.com → поиск «DietaGram» → Subscribe (FREE) → X-RapidAPI-Key', dgGetKey());
  if (k === null) return;
  dgSetKey(k);
  toast(dgHasKey() ? 'Ключ базы продуктов подключён' : 'Ключ удалён');
  renderFoods();
}

function _dgNum(v) { v = parseFloat(String(v).replace(',', '.')); return isFinite(v) ? Math.round(v * 10) / 10 : 0; }

/* Ответ DietaGram: { dishes: [{ name, caloric, protein, fat, carbon, ... }] } — значения на 100 г. */
function _dgMapDish(d) {
  const name = (d.name || '').trim();
  const kcal = _dgNum(d.caloric);
  if (!name || !kcal) return null;
  return {
    n: name,
    b: 'DietaGram',
    k: Math.round(kcal),
    p: _dgNum(d.protein),
    f: _dgNum(d.fat),
    c: _dgNum(d.carbon),
    src: 'dg',
    fav: false,
    recent: false,
    portions: [{ n: 'г', g: 1 }, { n: 'порция', g: 100 }],
  };
}

async function _dgFetch(path) {
  const res = await fetch('https://' + DG_CFG.host + path, {
    headers: {
      'X-RapidAPI-Key': dgGetKey(),
      'X-RapidAPI-Host': DG_CFG.host,
    },
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

async function dgSearch(query) {
  const data = await _dgFetch('/apiFood.php?name=' + encodeURIComponent(query) + '&lang=ru');
  return (data.dishes || []).map(_dgMapDish).filter(Boolean).slice(0, 10);
}

async function dgBarcode(code) {
  const data = await _dgFetch('/apiBarcode.php?barcode=' + encodeURIComponent(code));
  const items = (data.dishes || []).map(_dgMapDish).filter(Boolean);
  if (!items.length) return null;
  items[0].code = String(code);
  return items[0];
}

/* ─── Общий интернет-поиск: DietaGram (если есть ключ) → Open Food Facts ─── */
let _extBusy = false;
async function searchExternal() {
  const q = curQuery.trim();
  if (q.length < 3 || _extBusy) return;
  _extBusy = true;
  const btn = document.getElementById('offSearchBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Ищем в интернете…'; }
  let found = [], failures = 0, sources = 0;
  if (dgHasKey()) {
    sources++;
    try { found = found.concat(await dgSearch(q)); } catch (e) { failures++; }
  }
  sources++;
  try {
    const off = await offSearch(q);
    // не дублируем то, что уже нашлось в DietaGram
    off.forEach(function (o) {
      if (!found.some(function (f) { return f.n.toLowerCase() === o.n.toLowerCase(); })) found.push(o);
    });
  } catch (e) { failures++; }
  if (found.length) {
    found.slice(0, 12).forEach(function (f) { f._justFound = true; addOffFood(f); });
    toast('Найдено в интернете: ' + Math.min(found.length, 12));
  } else if (failures >= sources) {
    toast('Сеть недоступна — проверьте подключение' + (dgHasKey() ? '' : ' или подключите ключ DietaGram'));
  } else {
    toast('Ничего не нашлось — попробуйте AI-распознавание');
  }
  _extBusy = false;
  renderFoods();
}
