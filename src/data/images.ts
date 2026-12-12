export const Images = {
  tangofeet: require('../../assets/images/board/tangofeet.jpg'),
  stage: require('../../assets/images/board/stage.jpg'),
  studio: require('../../assets/images/board/studio.jpg'),
  milonga: require('../../assets/images/board/milonga.jpg'),
  eiffel: require('../../assets/images/board/eiffel.jpg'),
  cafe: require('../../assets/images/board/cafe.jpg'),
  bandoneon: require('../../assets/images/board/bandoneon.jpg'),
  zen: require('../../assets/images/board/zen.jpg'),
  trail: require('../../assets/images/board/trail.jpg'),
  mountains: require('../../assets/images/board/mountains.jpg'),
  books: require('../../assets/images/board/books.jpg'),
  cooking: require('../../assets/images/board/cooking.jpg'),
  fy_tango: require('../../assets/images/board/fy_tango.png'),
  fy_paris: require('../../assets/images/board/fy_paris.png'),
  fy_run: require('../../assets/images/board/fy_run.png'),
  fy_mountains: require('../../assets/images/board/fy_mountains.png'),
  selfie: require('../../assets/images/board/selfie.png'),
  il_pottery: require('../../assets/images/board/il_pottery.png'),
  il_language: require('../../assets/images/board/il_language.png'),
} as const;

export type ImageKey = keyof typeof Images;
