// The food plan, shared by the Nutrition tab and a meal's own page: today's plan as the server last sent it, and which
// of each meal time's two choices she is looking at ("Swap"). What she ate is in ui.tsx (useEaten).
import { foodToday, logMeal, type FoodDay, type Meal, type MealSlot, type Plan } from './api';
import { getEaten, setEaten, store } from './ui';

const planStore = store<Plan | null>(null);
export const usePlanData = planStore.useValue;
export const setPlanData = planStore.set;

// Per meal time, the choice shown (the first one until she swaps). ponytail: on this phone, for today.
const pickStore = store<Record<string, string>>({});
export const usePicked = pickStore.useValue;
export const setPicked = (slot: string, meal: string) => pickStore.set({ ...pickStore.get(), [slot]: meal });

// Petals for a whole day eaten: counts up when a tick (on the plan or on a meal's own page) completes every meal time
// of today's plan. A real achievement, so never on a page load (CLAUDE.md).
const dayDoneStore = store(0);
export const useDayDone = dayDoneStore.useValue;
export function ateMeal(slot: string, meal: string, eaten: Record<string, string>) {
  const slots = planStore.get()?.slots ?? [];
  const next = { ...eaten, [slot]: meal };
  if (slots.length && slots.every((x) => x.options.some((o) => o.id === next[x.id]))) dayDoneStore.set(dayDoneStore.get() + 1);
}

// Today's food log, shared by the rings and the log card on Nutrition: what she told Sakhi and the plan meals she
// ticked, with calories, protein, iron and calcium against her day's need (all worked out on the server).
const foodDayStore = store<FoodDay | null>(null);
export const useFoodDay = foodDayStore.useValue;
export const setFoodDay = foodDayStore.set;
export const loadFoodDay = () =>
  foodToday().then((d) => {
    foodDayStore.set(d);
    // the ticks follow the log: a meal ticked before the app restarted is still ticked
    for (const [slot, meal] of Object.entries(d.meals)) if (getEaten()[slot] !== meal) setEaten(slot, meal);
  });
// A tick on a plan meal (null: untick): on screen at once, logged with its dishes on the server
export function eatMeal(slot: string, meal: string | null) {
  setEaten(slot, meal);
  logMeal(slot, meal ?? '').then(foodDayStore.set).catch(() => {});
}

// The choice a meal time shows: the one she ate, else the one she swapped to, else the first.
export function shownMeal(slot: MealSlot, picked: Record<string, string>, eaten: Record<string, string>): Meal {
  return slot.options.find((o) => o.id === eaten[slot.id]) ?? slot.options.find((o) => o.id === picked[slot.id]) ?? slot.options[0];
}

// The meal time she is in now: the last one whose hour has come (before the first, it is still the night snack).
export function nowIndex(slots: MealSlot[], hour: number) {
  let i = slots.length - 1;
  slots.forEach((s, k) => {
    if (hour >= s.hour) i = k;
  });
  return hour < slots[0]?.hour ? slots.length - 1 : i;
}
