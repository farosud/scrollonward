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

export type LatLng = { lat: number; lng: number };

/**
 * The middle of each launch city (Plaza Independencia, the Obelisco). The app
 * stores a city and never a position, so this is what a live place's distance
 * is measured from. A city typed in freely has no center here: no distance is shown.
 */
const CITY_CENTER: Partial<Record<CityInfo['id'], LatLng>> = {
  mendoza: { lat: -32.8895, lng: -68.8458 },
  'buenos-aires': { lat: -34.6037, lng: -58.3816 },
};

export function cityCenter(city: CityInfo): LatLng | undefined {
  return CITY_CENTER[city.id];
}

/** Great-circle distance in kilometres. */
export function kmBetween(a: LatLng, b: LatLng): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}
