// Avertisseur, version 1 : alertes calculées depuis la semaine et programmées
// par expo-notifications. Une seule source de vérité : la liste calculée ici.
// Le module natif (setAlarmClock, écran plein format) arrive à l'étape suivante.
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { PlannedAlert } from './plan';

export const CH_SESSION = 'seances';
export const CH_ALARM = 'alarmes';
export { computeAlerts, alertKindFor } from './plan';
export type { PlannedAlert } from './plan';

export async function setupChannels() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CH_SESSION, {
    name: 'Séances',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 150, 250],
  });
  await Notifications.setNotificationChannelAsync(CH_ALARM, {
    name: 'Alarmes',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 600, 300, 600, 300, 600],
    bypassDnd: true,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });
}

let lastKey = '';

/** Reprogramme toutes les alertes des 7 prochains jours. */
export async function rescheduleAll(alerts: PlannedAlert[]) {
  const key = alerts.map((a) => `${a.id}@${a.at.getTime()}:${a.kind}`).join('|');
  if (key === lastKey) return;
  lastKey = key;
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return;
  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const a of alerts) {
    await Notifications.scheduleNotificationAsync({
      identifier: a.id,
      content: {
        title: a.title,
        body: a.body,
        sound: true,
        priority: a.kind === 'alarm' ? Notifications.AndroidNotificationPriority.MAX : Notifications.AndroidNotificationPriority.HIGH,
        data: { kind: a.kind },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: a.at,
        channelId: a.kind === 'alarm' ? CH_ALARM : CH_SESSION,
      },
    });
  }
}

export async function testAlarm(seconds = 5) {
  await Notifications.scheduleNotificationAsync({
    identifier: `test-${Date.now()}`,
    content: { title: 'Essai d\'alarme FeedMi', body: 'Si tu vois et entends ceci, tes alertes fonctionnent.', sound: true },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds, channelId: CH_ALARM },
  });
}

export interface Health {
  notifications: boolean;
  canAsk: boolean;
  scheduled: number;
  expected: number;
}

export async function health(expected: number): Promise<Health> {
  const p = await Notifications.getPermissionsAsync();
  const list = await Notifications.getAllScheduledNotificationsAsync();
  return {
    notifications: p.granted,
    canAsk: p.canAskAgain,
    scheduled: list.filter((n) => !n.identifier.startsWith('test-')).length,
    expected,
  };
}
