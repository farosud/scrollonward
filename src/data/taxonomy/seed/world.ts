import { rows, type SeedArea } from './types';

export const LANGUAGES: SeedArea = {
  area: 'languages',
  rows: rows(`
learn-french|Learn French|Aprender francés|french, france, paris, bonjour, frances, francia, idioma|L
learn-english|Learn English|Aprender inglés|english, ingles, toefl, ielts, idioma|L
learn-spanish|Learn Spanish|Aprender español|spanish, espanol, castellano, idioma|L
learn-portuguese|Learn Portuguese|Aprender portugués|portuguese, portugues, brasil, brazil|L
learn-italian|Learn Italian|Aprender italiano|italian, italiano, italia, italy|L
learn-german|Learn German|Aprender alemán|german, aleman, deutsch, alemania|L
learn-japanese|Learn Japanese|Aprender japonés|japanese, japones, hiragana, kanji, japon
learn-korean|Learn Korean|Aprender coreano|korean, coreano, hangul, corea
learn-mandarin|Learn Mandarin|Aprender chino mandarín|mandarin, chinese, chino, pinyin
learn-arabic|Learn Arabic|Aprender árabe|arabic, arabe
learn-russian|Learn Russian|Aprender ruso|russian, ruso, cyrillic
learn-sign-language|Learn sign language|Aprender lengua de señas|sign language, asl, lengua de senas|L
learn-latin|Learn Latin|Aprender latín|latin, classics
learn-greek|Learn Greek|Aprender griego|greek, griego, grecia
learn-dutch|Learn Dutch|Aprender neerlandés|dutch, neerlandes, holandes
learn-hebrew|Learn Hebrew|Aprender hebreo|hebrew, hebreo
pass-a-language-exam|Pass a language exam|Aprobar un examen de idioma|language exam, delf, dele, first certificate, examen de idioma
find-a-language-partner|Find a language partner|Encontrar un compañero de idioma|language exchange, tandem, intercambio de idiomas|L
read-a-book-in-another-language|Read a book in another language|Leer un libro en otro idioma|bilingual reading, leer en otro idioma
improve-my-accent|Improve my accent|Mejorar mi acento|accent, pronunciation, acento, pronunciacion
`),
};

export const TRAVEL: SeedArea = {
  area: 'travel',
  rows: rows(`
visit-paris|Visit Paris|Visitar París|paris, eiffel, eiffel tower, france, louvre, torre eiffel, francia
visit-buenos-aires|Visit Buenos Aires|Visitar Buenos Aires|buenos aires, obelisco, san telmo, la boca
visit-new-york|Visit New York|Visitar Nueva York|new york, nyc, manhattan, nueva york
visit-tokyo|Visit Tokyo|Visitar Tokio|tokyo, tokio, japan, japon
visit-rome|Visit Rome|Visitar Roma|rome, roma, colosseum, italy, coliseo
visit-london|Visit London|Visitar Londres|london, londres, big ben
visit-barcelona|Visit Barcelona|Visitar Barcelona|barcelona, gaudi, sagrada familia
visit-machu-picchu|Visit Machu Picchu|Visitar Machu Picchu|machu picchu, cusco, inca trail, camino del inca
visit-patagonia|Visit Patagonia|Visitar la Patagonia|patagonia, bariloche, el chalten, torres del paine, glaciar
visit-iguazu|See Iguazú Falls|Conocer las Cataratas del Iguazú|iguazu, falls, cataratas
visit-rio|Visit Rio de Janeiro|Visitar Río de Janeiro|rio de janeiro, copacabana, brasil
visit-mexico|Travel around Mexico|Recorrer México|mexico, cdmx, oaxaca, cancun
visit-greece|Visit the Greek islands|Visitar las islas griegas|greece, santorini, grecia, islas griegas
visit-iceland|Visit Iceland|Visitar Islandia|iceland, islandia, northern lights, auroras
visit-thailand|Visit Thailand|Visitar Tailandia|thailand, bangkok, tailandia
visit-morocco|Visit Morocco|Visitar Marruecos|morocco, marrakech, marruecos
backpack-south-america|Backpack South America|Mochilear por Sudamérica|backpacking, mochilero, mochilear, sudamerica
backpack-europe|Backpack Europe|Mochilear por Europa|europe, interrail, eurotrip, europa
solo-trip|Take a solo trip|Hacer un viaje sola o solo|solo travel, viajar solo, viajar sola
road-trip|Take a road trip|Hacer un viaje en auto|road trip, ruta, viaje en auto
weekend-getaways|Take more weekend getaways|Hacer más escapadas|weekend trip, getaway, escapada, fin de semana
see-the-northern-lights|See the northern lights|Ver auroras boreales|northern lights, aurora borealis, auroras boreales
go-on-a-safari|Go on a safari|Hacer un safari|safari, africa, kenya
live-abroad|Live abroad for a while|Vivir un tiempo afuera|live abroad, expat, vivir afuera, emigrar
travel-on-a-budget|Travel on a budget|Viajar con poco presupuesto|budget travel, cheap flights, viajar barato, vuelos baratos
visit-every-province|Visit a new place every month|Conocer un lugar nuevo cada mes|new places, explore my country, conocer lugares, viajar
`),
};

export const OUTDOORS: SeedArea = {
  area: 'outdoors',
  rows: rows(`
hike-aconcagua|Hike near Aconcagua|Hacer trekking cerca del Aconcagua|aconcagua, andes, hiking, trekking, mendoza, senderismo, montana|L
go-hiking|Go hiking every month|Salir de trekking cada mes|hiking, hike, trail, trekking, senderismo, caminata|L
go-camping|Go camping|Ir de camping|camping, tent, campfire, carpa, acampar, fogon|L
climb-a-mountain|Climb a mountain|Subir una montaña|mountaineering, summit, peak, cumbre, cerro, montanismo|L
rock-climbing|Climb outdoors|Escalar en roca|rock climbing, crag, escalada en roca|L
start-a-garden|Start a garden|Armar una huerta|garden, gardening, vegetables, huerta, jardin, jardineria
go-fishing|Go fishing|Ir a pescar|fishing, fly fishing, pesca, pescar|L
go-kayaking|Go kayaking|Salir en kayak|kayak, kayaking, paddle, rafting|L
learn-to-sail|Learn to sail|Aprender a navegar|sailing, sail, sailboat, velero, navegar|L
go-birdwatching|Go birdwatching|Observar aves|birdwatching, birding, birds, aves, avistaje|L
stargazing|Learn the night sky|Aprender el cielo nocturno|stargazing, astronomy, telescope, estrellas, astronomia, telescopio
go-horse-riding|Go horse riding|Andar a caballo|horse riding, horseback, equestrian, caballo, cabalgata, equitacion|L
mountain-biking|Go mountain biking|Hacer mountain bike|mountain bike, mtb, bici de montana|L
learn-to-scuba-dive|Learn to scuba dive|Aprender a bucear|scuba, diving, padi, buceo, bucear|L
go-paragliding|Try paragliding|Probar parapente|paragliding, parapente, skydiving, paracaidismo|L
sunrise-walks|Watch more sunrises|Ver más amaneceres|sunrise, sunset, amanecer, atardecer
spend-time-in-nature|Spend more time in nature|Pasar más tiempo en la naturaleza|nature, outdoors, forest, naturaleza, aire libre, bosque
picnic-more|Have more picnics|Hacer más picnics|picnic, park, parque, plaza
learn-survival-skills|Learn outdoor skills|Aprender técnicas de supervivencia|survival, bushcraft, knots, supervivencia, nudos
multi-day-trek|Do a multi-day trek|Hacer una travesía de varios días|multi day trek, thru hike, travesia, refugio|L
`),
};
