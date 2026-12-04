import type { Food } from './model';
import { Capacitor, CapacitorHttp } from '@capacitor/core';

export function normalizeBarcode(input: string): string | undefined {
  const value = input.trim();
  // Only accept GTIN-8/12/13/14; an arbitrary string must never enter a URL.
  if (!/^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(value)) return undefined;
  const sum = [...value.slice(0, -1)].reverse().reduce((n, digit, i) => n + Number(digit) * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - sum % 10) % 10 === Number(value.at(-1)) ? value : undefined;
}
function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function amount(value: unknown, max: number): number | undefined {
  const number = typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : value;
  return typeof number === 'number' && Number.isFinite(number) && number >= 0 && number <= max ? number : undefined;
}
function label(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, 100) : '';
}

export function parseFoodFacts(payload: unknown, barcode: string): Food {
  const root = object(payload), p = object(root.product), n = object(p.nutriments);
  if (root.status !== 1 || !Object.keys(p).length) throw new Error('В открытом каталоге продукт не найден. Добавьте его по этикетке.');
  const received = typeof p.code === 'string' ? p.code : typeof root.code === 'string' ? root.code : '';
  if (!received || received.padStart(14, '0') !== barcode.padStart(14, '0')) throw new Error('Ответ каталога не соответствует штрихкоду.');
  if (p.nutrition_data_per === '100ml' || p.nutrition_data_per === '100 ml' || p.product_quantity_unit === 'ml' || p.product_quantity_unit === 'cl' || p.product_quantity_unit === 'l') throw new Error('В каталоге указаны данные на объём. Для дневника в граммах внесите данные с этикетки вручную.');
  const name = label(p.product_name_ru) || label(p.product_name);
  const kcal = amount(n['energy-kcal_100g'], 1000), protein = amount(n.proteins_100g, 100), fat = amount(n.fat_100g, 100), carbs = amount(n.carbohydrates_100g, 100);
  if (!name || kcal === undefined || protein === undefined || fat === undefined || carbs === undefined) throw new Error('В каталоге недостаточно данных на 100 г. Проверьте упаковку и заполните карточку вручную.');
  // OFF standardized nutrient amounts for calcium and iron are in grams.
  const calcium = amount(n.calcium_100g, 100), iron = amount(n.iron_100g, 100);
  return { id: 'off:' + barcode, name, brand: label(p.brands) || undefined, barcode,
    source: 'Open Food Facts · ODbL', kcal, protein, fat, carbs, fiber: amount(n.fiber_100g, 100),
    calciumMg: calcium === undefined ? undefined : calcium * 1000,
    ironMg: iron === undefined ? undefined : iron * 1000 };
}

let lastRequest = 0;
export async function lookupFood(barcode: string): Promise<Food> {
  const normalized = normalizeBarcode(barcode);
  if (!normalized) throw new Error('Проверьте штрихкод и контрольную цифру.');
  if (Date.now() - lastRequest < 4500) throw new Error('Повторите поиск через несколько секунд.');
  lastRequest = Date.now();
  const url = new URL('https://world.openfoodfacts.org/api/v2/product/' + normalized + '.json');
  url.searchParams.set('fields', 'code,product_name,product_name_ru,brands,nutriments,nutrition_data_per,product_quantity_unit');
  url.searchParams.set('app_name', 'MAKAK FIT');
  url.searchParams.set('app_version', import.meta.env.VITE_APP_VERSION || '2.5.0');
  const app = 'MAKAK-FIT/2.5.0 (https://github.com/makakaplay/MAKAK-FIT)';
  let data: unknown;
  if (Capacitor.isNativePlatform()) {
    const response = await CapacitorHttp.get({ url: url.href, headers: { 'User-Agent': app, Accept: 'application/json' }, connectTimeout: 10000, readTimeout: 10000 });
    if (response.status < 200 || response.status >= 300) throw new Error('Каталог недоступен или продукт не найден. Введите данные вручную.');
    data = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
  } else {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(url.href, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal: controller.signal, headers: { 'X-User-Agent': app } });
      if (!response.ok) throw new Error('Каталог недоступен или продукт не найден. Введите данные вручную.');
      data = await response.json();
    } finally { clearTimeout(timeout); }
  }
  return parseFoodFacts(data, normalized);
}
