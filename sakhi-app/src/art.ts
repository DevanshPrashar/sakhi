// Pictures the design uses, added as they arrive (see assets/ASSETS.md for the list and sizes). A screen shows a
// picture only when it is listed here, and lays out cleanly without it.
//   Meal photos:      assets/meals/<meal id>.jpg   → MEAL_PHOTO['<meal id>'] = require('../assets/meals/<meal id>.jpg')
//   Kitchen drawings: assets/kitchen/<item id>.png → KITCHEN_ART['<item id>'] = require('../assets/kitchen/<item id>.png')
import type { ImageSourcePropType } from 'react-native';

export const MEAL_PHOTO: Record<string, ImageSourcePropType> = {
  // On waking (9 Dec, Gemini)
  soaked_nuts: require('../assets/meals/soaked_nuts.jpg'),
  milk_dates: require('../assets/meals/milk_dates.jpg'),
  chana_water: require('../assets/meals/chana_water.jpg'),
  methi_almonds: require('../assets/meals/methi_almonds.jpg'),
  ragi_malt: require('../assets/meals/ragi_malt.jpg'),
  fruit_walnuts: require('../assets/meals/fruit_walnuts.jpg'),
  sattu_drink: require('../assets/meals/sattu_drink.jpg'),
  dry_fruit_mix: require('../assets/meals/dry_fruit_mix.jpg'),
  egg_early: require('../assets/meals/egg_early.jpg'),
};
export const KITCHEN_ART: Record<string, ImageSourcePropType> = {
  // Cut from the onboarding mockup (9 Dec): the rest come from Gemini
  rice: require('../assets/kitchen/rice.png'),
  moong: require('../assets/kitchen/moong.png'),
  curd: require('../assets/kitchen/curd.png'),
  egg: require('../assets/kitchen/egg.png'),
  paneer: require('../assets/kitchen/paneer.png'),
  sweet_potato: require('../assets/kitchen/sweet_potato.png'),
  corn: require('../assets/kitchen/corn.png'),
  milk: require('../assets/kitchen/milk.png'),
  greens: require('../assets/kitchen/greens.png'),
};
// The welcome screen's mother and baby (assets/welcome-mother.png): until it arrives, the Sakhi mark in a soft halo.
export const WELCOME_ART: ImageSourcePropType | null = require('../assets/welcome-mother.png');
