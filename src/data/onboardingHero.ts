import { Images } from '@/src/data/images';

/**
 * Welcome screen: a full-bleed, two column mosaic. Each tile slowly crossfades
 * between its two photos. `flex` is the tile's share of the column height.
 */
export type MosaicTile = { flex: number; images: [number, number] };

export const WELCOME_MOSAIC: [MosaicTile[], MosaicTile[]] = [
  [
    { flex: 1.3, images: [Images.tangofeet, Images.bandoneon] },
    { flex: 0.85, images: [Images.cafe, Images.books] },
    { flex: 1, images: [Images.trail, Images.cooking] },
  ],
  [
    { flex: 0.9, images: [Images.eiffel, Images.mountains] },
    { flex: 1.3, images: [Images.stage, Images.milonga] },
    { flex: 0.95, images: [Images.zen, Images.studio] },
  ],
];

/** Order in which the mosaic tiles swap photo, as [column, row]. */
export const MOSAIC_SWAP_ORDER: [number, number][] = [
  [1, 0],
  [0, 1],
  [1, 1],
  [0, 0],
  [1, 2],
  [0, 2],
];

/**
 * Swap screen: an endless marquee of goal-tied cards. `ratio` is height over
 * width, so the columns stay a staggered masonry at any screen size.
 */
export type MarqueeTile = { img: number; label: string; ratio: number };

export const MARQUEE_TILES: MarqueeTile[] = [
  { img: Images.tangofeet, label: 'Dance tango', ratio: 1.55 },
  { img: Images.eiffel, label: 'Visit Paris', ratio: 1.2 },
  { img: Images.milonga, label: 'Dance a tanda', ratio: 1.3 },
  { img: Images.cafe, label: 'Learn French', ratio: 1.15 },
  { img: Images.stage, label: 'Milonga night', ratio: 1.6 },
  { img: Images.mountains, label: 'Hike the Andes', ratio: 1.15 },
  { img: Images.trail, label: 'Run a 10k', ratio: 1.35 },
  { img: Images.zen, label: 'Meditate', ratio: 1.1 },
  { img: Images.studio, label: 'First class', ratio: 1.25 },
  { img: Images.books, label: 'Read 24 books', ratio: 1.2 },
  { img: Images.cooking, label: 'Cook at home', ratio: 1.35 },
  { img: Images.bandoneon, label: 'Bandoneon', ratio: 1.5 },
];

/** Points per second for each marquee column. Negative scrolls downward. */
export const MARQUEE_SPEEDS = [18, -13, 22, -16, 20, -14] as const;
