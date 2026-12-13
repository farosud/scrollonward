import type { CityInfo } from './types';

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const MENDOZA = ['mendoza', 'godoy cruz', 'chacras de coria', 'lujan de cuyo', 'maipu', 'guaymallen', 'las heras'];
const BUENOS_AIRES = ['buenos aires', 'caba', 'capital federal', 'bs as', 'baires', 'palermo', 'san telmo', 'almagro', 'recoleta', 'belgrano', 'villa crespo'];

/** The city the demo is set in. Used when the user has not typed one. */
export const DEFAULT_CITY: CityInfo = { id: 'mendoza', label: 'Mendoza' };

/**
 * Turns the free typed city into one of the two curated launch cities, or
 * "other" (kept by name, with generic local cards and no curated events).
 */
export function resolveCity(text: string | undefined | null): CityInfo {
  const t = plain(text ?? '');
  if (!t) return DEFAULT_CITY;
  const has = (names: string[]) => names.some((n) => ` ${t} `.includes(` ${n} `));
  if (has(MENDOZA)) return { id: 'mendoza', label: 'Mendoza' };
  if (has(BUENOS_AIRES)) return { id: 'buenos-aires', label: 'Buenos Aires' };
  return { id: 'other', label: (text ?? '').trim().replace(/\s+/g, ' ') };
}

/** Both launch cities are UTC-3 all year, so dates are worked out without the device time zone. */
export const CITY_UTC_OFFSET_MS = -3 * 3600_000;
