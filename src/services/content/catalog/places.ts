/** Mock places: the demo goals' curated spots in Mendoza, and a generator for every other goal and city. */
import { PLACES } from '@/src/data/feed';
import type { GoalArea, Place } from '@/src/domain';

import { hash } from '../rng';
import type { CityInfo, GoalInfo } from '../types';

const AREAS: Record<'mendoza' | 'buenos-aires', string[]> = {
  mendoza: ['Ciudad de Mendoza', 'Godoy Cruz, Mendoza', 'Chacras de Coria', 'Quinta Sección, Mendoza', 'Luján de Cuyo'],
  'buenos-aires': ['Palermo, Buenos Aires', 'San Telmo, Buenos Aires', 'Almagro, Buenos Aires', 'Villa Crespo, Buenos Aires', 'Belgrano, Buenos Aires'],
};

/** What a place for this kind of goal is called, and what you do there. */
const VENUES: Record<GoalArea, [venue: string, what: string][]> = {
  fitness: [['Club', 'Beginner group session'], ['Estudio', 'Intro class'], ['Parque', 'Free outdoor meetup']],
  sports: [['Club', 'Beginner practice'], ['Escuela', 'Intro clinic'], ['Polideportivo', 'Open play hour']],
  health: [['Centro', 'Intro workshop'], ['Espacio', 'Weekly group'], ['Casa', 'Open talk']],
  dance: [['Estudio', 'Beginner class'], ['Salón', 'Open practice'], ['Academia', 'Intro workshop']],
  music: [['Escuela', 'Intro lesson'], ['Taller', 'Beginner ensemble'], ['Casa', 'Open jam for learners']],
  languages: [['Café', 'Conversation table'], ['Instituto', 'Trial class'], ['Club', 'Language exchange']],
  cooking: [['Cocina', 'Hands-on workshop'], ['Taller', 'Beginner class'], ['Mercado', 'Tasting and demo']],
  travel: [['Librería', 'Trip planning evening'], ['Café', 'Travelers meetup'], ['Club', 'Slide night']],
  outdoors: [['Club', 'Beginner outing'], ['Colectivo', 'Guided day trip'], ['Refugio', 'Intro talk']],
  career: [['Espacio', 'Open coworking day'], ['Club', 'Peer meetup'], ['Aula', 'Evening workshop']],
  money: [['Aula', 'Beginner workshop'], ['Club', 'Monthly meetup'], ['Biblioteca', 'Free talk']],
  creativity: [['Taller', 'Intro class'], ['Estudio', 'Open studio hour'], ['Atelier', 'Beginner workshop']],
  mindfulness: [['Sala', 'Guided sit'], ['Espacio', 'Intro session'], ['Jardín', 'Morning practice']],
  relationships: [['Café', 'Social evening'], ['Club', 'Weekly meetup'], ['Espacio', 'Open workshop']],
  community: [['Centro', 'Volunteer welcome'], ['Biblioteca', 'Neighbors meetup'], ['Club', 'Open day']],
  learning: [['Biblioteca', 'Study group'], ['Librería', 'Reading circle'], ['Aula', 'Open class']],
  home: [['Taller', 'Hands-on workshop'], ['Vivero', 'Weekend demo'], ['Ferretería', 'Free how-to hour']],
  style: [['Atelier', 'Intro session'], ['Taller', 'Beginner workshop'], ['Estudio', 'Open evening']],
  tech: [['Lab', 'Beginner meetup'], ['Espacio', 'Hack evening'], ['Club', 'Study group']],
};

const NAMES = ['del Parque', 'Abierto', 'Central', 'del Barrio', 'Nuevo', 'La Esquina', 'del Sol', 'Los Andes', 'El Patio', 'Compañía'];
const SLOTS = ['Monday 19:00', 'Tuesday 19:30', 'Wednesday 18:30', 'Thursday 20:00', 'Friday 18:00', 'Saturday 10:30', 'Saturday 17:00', 'Sunday 11:00'];
const PERKS = ['First class free', 'First visit free', 'Beginners welcome', 'Small friendly group', 'Bring a friend for free', 'Materials included', 'Pay what you like'];

/** How many places a goal has in one city. */
export const PLACES_PER_GOAL = 5;

/**
 * Deterministic: the same goal and city always give the same places. Goals
 * with no local side (and no demo catalog) have none.
 */
export function placesFor(goal: GoalInfo, city: CityInfo): Place[] {
  if (!goal.local) return [];
  const out: Place[] = [];
  if (goal.catalog && city.id === 'mendoza') out.push(PLACES[goal.catalog]);
  const venues = VENUES[goal.area];
  const where = city.id === 'other' ? [city.label] : AREAS[city.id];
  for (let i = 0; out.length < PLACES_PER_GOAL; i++) {
    const h = hash(`${goal.id}|${city.id}|${city.label}|${i}`);
    const [venue, what] = venues[(h + i) % venues.length];
    const name = `${venue} ${goal.short} ${NAMES[(h >>> 3) % NAMES.length]}`;
    if (out.some((p) => p.name === name)) continue;
    const when = SLOTS[(h >>> 7) % SLOTS.length];
    out.push({
      name,
      what,
      when,
      where: where[(h >>> 11) % where.length],
      km: Math.round((0.8 + ((h >>> 5) % 52) / 10) * 10) / 10,
      rating: Math.round((4.5 + ((h >>> 9) % 5) / 10) * 10) / 10,
      perk: PERKS[(h >>> 13) % PERKS.length],
      planTitle: `${what} at ${name}, ${when}`,
    });
  }
  return out;
}
