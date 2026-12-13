/**
 * Curated local events for the two launch cities, Mendoza and Buenos Aires.
 * These are example listings for the demo (the cards say so): weekly slots a
 * local curator would keep up to date. Dates are worked out from "now".
 *
 * `for` lists what an event helps: a demo goal ("tango"), a taxonomy id
 * ("dance-salsa") or a whole area ("area:dance").
 */
import type { CityId } from '../types';

export type CuratedEvent = {
  id: string;
  city: Exclude<CityId, 'other'>;
  for: string[];
  title: string;
  /** 0 is Sunday. */
  weekday: number;
  /** 24 hour, city time. */
  time: string;
  where: string;
  note: string;
  price: string;
};

const [SUN, MON, TUE, WED, THU, FRI, SAT] = [0, 1, 2, 3, 4, 5, 6];
const M = 'mendoza' as const;
const B = 'buenos-aires' as const;

const ev = (id: string, city: typeof M | typeof B, tags: string, title: string, weekday: number, time: string, where: string, note: string, price: string): CuratedEvent => ({
  id, city, for: tags.split(' '), title, weekday, time, where, note, price,
});

export const CURATED_EVENTS: CuratedEvent[] = [
  // Mendoza
  ev('mza-milonga-viernes', M, 'tango go-to-a-milonga', 'Milonga del Viernes', FRI, '21:30', 'Ciudad de Mendoza', 'Beginner hour at 21:30, social dancing from 22:30', 'Entry ARS 6,000'),
  ev('mza-practica-plaza', M, 'tango area:dance', 'Práctica in the plaza', SUN, '18:00', 'Plaza Independencia', 'Open air practice, come alone or with a friend', 'Free'),
  ev('mza-tango-clase-abierta', M, 'tango bando', 'Open tango class with live music', WED, '20:00', 'Godoy Cruz, Mendoza', 'A bandoneon player joins for the last half hour', 'Entry ARS 4,000'),
  ev('mza-paris-talk', M, 'paris area:travel', 'An evening in Paris: travel talk', WED, '19:00', 'Librería Viajera, Mendoza', 'Two travelers share their favorite quiet corners', 'Free'),
  ev('mza-travel-swap', M, 'paris area:travel', 'Travelers map swap', SAT, '11:00', 'Café del Faro, Mendoza', 'Bring a guidebook, leave with a new one and a few tips', 'Free'),
  ev('mza-french-film', M, 'french paris', 'French film night', THU, '20:00', 'Cine Universidad, Mendoza', 'Subtitled, with a short chat in easy French after', 'Entry ARS 3,000'),
  ev('mza-language-exchange', M, 'french area:languages', 'Language exchange evening', TUE, '19:30', 'Ciudad de Mendoza', 'Tables by language and level, beginners welcome', 'Free'),
  ev('mza-sunrise-5k', M, 'run area:fitness', 'Sunrise 5k in the park', SUN, '8:00', 'Parque General San Martín', 'Untimed, friendly, walkers welcome', 'Free'),
  ev('mza-run-social', M, 'run', 'Thursday social run', THU, '19:30', 'Parque General San Martín', 'Easy pace groups for 3k, 5k and 8k', 'Free'),
  ev('mza-sunrise-sit', M, 'calm area:mindfulness', 'Sunrise sit by the lake', SAT, '7:00', 'Parque General San Martín', 'Twenty quiet minutes, then mate', 'Free'),
  ev('mza-yoga-parque', M, 'calm area:mindfulness area:health', 'Slow stretch and breathing in the park', SUN, '10:00', 'Parque Central, Mendoza', 'Bring a mat or a towel, all levels', 'Pay what you like'),
  ev('mza-full-moon-walk', M, 'hike area:outdoors', 'Evening walk, Cerro Arco', SAT, '18:30', 'El Challao, Mendoza', 'Easy pace, bring a headlamp and a warm layer', 'Free'),
  ev('mza-hike-intro', M, 'hike go-hiking area:outdoors', 'Beginner day hike meetup', SUN, '8:30', 'Meets at Plaza Independencia', 'A guided walk in the foothills, back by lunch', 'Entry ARS 9,000'),
  ev('mza-open-studio', M, 'pottery area:creativity', 'Open studio night', FRI, '18:00', 'Taller Barro Lento, Chacras', 'Try the wheel for an hour, no experience needed', 'Entry ARS 4,500'),
  ev('mza-feria-artesanos', M, 'pottery area:creativity area:style', 'Makers fair', SAT, '17:00', 'Plaza Independencia', 'Meet local potters and makers, ask how they started', 'Free'),
  ev('mza-market-tour', M, 'cook area:cooking', 'Market tour and tasting', SAT, '10:00', 'Mercado Central, Mendoza', 'Pick what is in season with a local cook', 'Entry ARS 5,000'),
  ev('mza-empanada-night', M, 'cook', 'Empanada folding night', TUE, '20:00', 'Cocina Abierta, Mendoza', 'Learn the repulgue, take a dozen home', 'Entry ARS 7,000'),
  ev('mza-silent-reading', M, 'read area:learning', 'Silent reading hour', WED, '19:00', 'Café del Faro, Mendoza', 'Bring any book, read together, chat after', 'Free'),
  ev('mza-book-swap', M, 'read', 'Sunday book swap', SUN, '16:00', 'Librería El Faro, Mendoza', 'Bring one book, take one home', 'Free'),
  ev('mza-bando-trio', M, 'bando tango area:music', 'Bandoneon live: tango trio', SAT, '21:00', 'Teatro Independencia, Mendoza', 'Sit close and watch the bellows breathe', 'Entry ARS 8,000'),
  ev('mza-open-jam', M, 'bando area:music', 'Open rehearsal for learners', MON, '19:00', 'Escuela de Fuelle, Godoy Cruz', 'Listen in or bring your instrument', 'Free'),
  ev('mza-pena', M, 'dance-folklore area:dance area:music', 'Peña with a beginner chacarera class', FRI, '21:00', 'Ciudad de Mendoza', 'Class first, then live music and dancing', 'Entry ARS 5,000'),
  // Buenos Aires
  ev('bue-milonga-barrio', B, 'tango go-to-a-milonga', 'Neighborhood milonga with beginner class', FRI, '21:00', 'Almagro, Buenos Aires', 'Class at 21:00, friendly floor from 22:30', 'Entry ARS 8,000'),
  ev('bue-practica-domingo', B, 'tango area:dance', 'Sunday práctica', SUN, '18:30', 'San Telmo, Buenos Aires', 'Relaxed practice, rotating partners, all levels', 'Entry ARS 5,000'),
  ev('bue-tango-plaza', B, 'tango bando', 'Open air tango in the square', SUN, '20:00', 'Plaza Dorrego, San Telmo', 'Watch, listen and join when you feel like it', 'Free'),
  ev('bue-paris-cine', B, 'paris french area:travel', 'Paris on screen: film and talk', THU, '19:30', 'Recoleta, Buenos Aires', 'A classic set in Paris, with a short chat after', 'Entry ARS 4,000'),
  ev('bue-travel-meetup', B, 'paris area:travel', 'Trip planning meetup', TUE, '19:00', 'Palermo, Buenos Aires', 'Bring your dates and questions, leave with a plan', 'Free'),
  ev('bue-french-table', B, 'french area:languages', 'French conversation table', WED, '18:30', 'Palermo, Buenos Aires', 'Beginner table with a patient host', 'Free with a coffee'),
  ev('bue-language-exchange', B, 'french area:languages', 'Language exchange night', MON, '19:30', 'Villa Crespo, Buenos Aires', 'Ten minute rounds, many languages', 'Free'),
  ev('bue-bosques-5k', B, 'run area:fitness', 'Saturday 5k in the park', SAT, '8:30', 'Bosques de Palermo', 'Untimed and friendly, all paces', 'Free'),
  ev('bue-run-costanera', B, 'run', 'Riverside easy run', WED, '19:00', 'Costanera Sur, Buenos Aires', 'Pace groups from run-walk to 8k', 'Free'),
  ev('bue-morning-sit', B, 'calm area:mindfulness area:health', 'Morning sit in the garden', SAT, '8:00', 'Jardín Botánico, Palermo', 'Twenty minutes guided, then quiet', 'Pay what you like'),
  ev('bue-breath-evening', B, 'calm area:mindfulness', 'Evening breathing circle', TUE, '19:30', 'Belgrano, Buenos Aires', 'A calm hour to end the day', 'Entry ARS 3,500'),
  ev('bue-reserva-walk', B, 'hike area:outdoors', 'Nature reserve walk', SUN, '9:00', 'Reserva Ecológica Costanera Sur', 'Flat trails, river views, good first training walk', 'Free'),
  ev('bue-hike-talk', B, 'hike go-hiking area:outdoors', 'Andes trekking: beginner talk', THU, '19:00', 'Palermo, Buenos Aires', 'Gear, seasons and first routes, with photos', 'Free'),
  ev('bue-open-wheel', B, 'pottery area:creativity', 'Open wheel evening', FRI, '18:30', 'Villa Crespo, Buenos Aires', 'One hour at the wheel with a teacher nearby', 'Entry ARS 6,000'),
  ev('bue-feria-ceramica', B, 'pottery area:creativity area:style', 'Ceramics and makers fair', SAT, '15:00', 'Palermo, Buenos Aires', 'Meet makers and see what a year of practice looks like', 'Free'),
  ev('bue-market-cooking', B, 'cook area:cooking', 'Market morning and cooking demo', SAT, '10:30', 'Mercado de San Telmo', 'Shop with a cook, then watch a simple lunch come together', 'Entry ARS 6,500'),
  ev('bue-pasta-night', B, 'cook', 'Fresh pasta night', WED, '20:00', 'Almagro, Buenos Aires', 'Flour, eggs and a rolling pin. Eat what you make', 'Entry ARS 9,000'),
  ev('bue-silent-reading', B, 'read area:learning', 'Silent book club', THU, '19:00', 'Palermo, Buenos Aires', 'An hour of reading together, then a chat', 'Free with a coffee'),
  ev('bue-book-walk', B, 'read', 'Bookshop walk on Avenida Corrientes', SAT, '16:00', 'Avenida Corrientes, Buenos Aires', 'Five bookshops, one slow afternoon', 'Free'),
  ev('bue-bando-live', B, 'bando tango area:music', 'Bandoneon quartet, early show', FRI, '20:00', 'San Telmo, Buenos Aires', 'A small room, close to the musicians', 'Entry ARS 10,000'),
  ev('bue-orquesta-escuela', B, 'bando area:music', 'Student orchestra open rehearsal', TUE, '18:30', 'Almagro, Buenos Aires', 'Hear learners play tango classics together', 'Free'),
  ev('bue-pena', B, 'dance-folklore area:dance area:music', 'Peña with a beginner folklore class', SAT, '21:00', 'Palermo, Buenos Aires', 'Chacarera basics first, then live music', 'Entry ARS 6,000'),
];
