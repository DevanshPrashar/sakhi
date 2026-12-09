// The food plan, shared by the Nutrition tab and a meal's own page: today's plan as the server last sent it, and which
// of each meal time's two choices she is looking at ("Swap"). What she ate is in ui.tsx (useEaten).
import type { Meal, MealSlot, Plan } from './api';
import { store } from './ui';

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
