// Reminders on the phone itself (no server push), in groups: each group has its own identifier prefix, so the meal
// reminders, her appointments and the vaccine visits can be rescheduled without wiping each other. Not on the web.
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import type { DayPlan } from './api';
import type { Lang } from './ui';

if (Platform.OS !== 'web')
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });

export const canRemind = async () =>
  Platform.OS !== 'web' && (await Notifications.requestPermissionsAsync()).granted; // asks once, then returns her answer

type Remind = { title: string; body: string } & (
  | { daily: { hour: number; minute: number } }
  | { at: Date });

// Replace every scheduled reminder whose id starts with `group` by these.
export async function replaceGroup(group: string, channel: { id: string; name: string }, items: Remind[]) {
  if (Platform.OS === 'web') return;
  await Notifications.setNotificationChannelAsync(channel.id, { name: channel.name, importance: AndroidImportance.HIGH });
  for (const n of await Notifications.getAllScheduledNotificationsAsync())
    // ours are "sakhi.<group>.<n>"; one without the prefix was scheduled before groups existed (all meal reminders)
    if (n.identifier.startsWith(`sakhi.${group}.`) || !n.identifier.startsWith('sakhi.')) await Notifications.cancelScheduledNotificationAsync(n.identifier);
  let i = 0;
  for (const r of items) {
    const trigger = 'daily' in r
      ? { type: Notifications.SchedulableTriggerInputTypes.DAILY, ...r.daily, channelId: channel.id } as const
      : { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: channel.id } as const;
    await Notifications.scheduleNotificationAsync({ identifier: `sakhi.${group}.${i++}`, content: { title: r.title, body: r.body }, trigger });
  }
}

const at = (date: Date, hour: number) => {
  const d = new Date(date);
  d.setHours(hour, 0, 0, 0);
  return d;
};
const dayOf = (iso: string) => new Date(`${iso}T00:00:00`);

// Her appointments (Safar, or told to Sakhi in Talk): the evening before at 7 pm, and 8 am on the day. Her vaccine
// visits not yet marked: the evening before. Never at night (a 3 am feed is not a time for a nudge).
export async function remindPlans(plans: DayPlan[], vaccines: { day: number; when: string; when_hi: string; status: string | null }[],
  today: number | null, lang: Lang) {
  if (Platform.OS === 'web') return;
  const hi = lang === 'hi';
  const now = new Date();
  const items: Remind[] = [];
  for (const p of plans) {
    const day = dayOf(p.date);
    const time = p.time ? (hi ? `, ${p.time} बजे` : ` at ${p.time}`) : '';
    const eve = at(new Date(day.getTime() - 86400000), 19);
    if (eve > now) items.push({ at: eve, title: hi ? `कल: ${p.title}${time}` : `Tomorrow: ${p.title}${time}`,
      body: hi ? 'सखी में सफ़र पर देखिए।' : 'See it in Journey in Sakhi.' });
    const morning = at(day, 8);
    if (morning > now) items.push({ at: morning, title: hi ? `आज: ${p.title}${time}` : `Today: ${p.title}${time}`,
      body: hi ? 'सखी में सफ़र पर देखिए।' : 'See it in Journey in Sakhi.' });
  }
  if (today !== null)
    for (const v of vaccines.filter((x) => x.status === null && x.day > today)) {
      const eve = at(new Date(now.getTime() + (v.day - today - 1) * 86400000), 19);
      if (eve > now) items.push({ at: eve, title: hi ? `कल: टीके की विज़िट (${v.when_hi})` : `Tomorrow: vaccine visit (${v.when})`,
        body: hi ? 'बच्चे का टीका कार्ड साथ ले जाइए।' : "Take your baby's vaccine card with you." });
    }
  if (items.length && !(await canRemind())) return; // ask for permission only once there is something to remind
  await replaceGroup('plan', { id: 'plans', name: hi ? 'अपॉइंटमेंट की याद' : 'Appointment reminders' }, items.slice(0, 40));
}
