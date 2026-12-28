import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import { DateTime } from "luxon";
import { Platform } from "react-native";
import {
  StoredState,
  StoredTimings,
  PrayerName,
  PRAYER_KEYS,
  NOTIF_CHANNEL_ID,
  saveState,
  loadState,
  getMethodOverride,
} from "./prayer-storage";

// Device-local calendar date (no UTC shift)
export const localDateISO = () => DateTime.now().toFormat("yyyy-LL-dd");

// Aladhan date string, in the current device zone
export const dateForApi = () => DateTime.now().toFormat("dd-LL-yyyy");

export function cleanHHmm(raw: string): string {
  const m = raw.match(/\b(\d{1,2}):(\d{2})\b/);
  if (!m) throw new Error(`Invalid time format: ${raw}`);
  return `${m[1].padStart(2, "0")}:${m[2]}`;
}

export function parseHHmm(hhmm: string): { hour: number; minute: number } {
  const [h, m] = hhmm.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59)
    throw new Error(`Bad HH:mm: ${hhmm}`);
  return { hour: h, minute: m };
}

export function toDeviceLocalHourMinute(
  hhmm: string,
  tz?: string,
): { hour: number; minute: number } {
  const { hour, minute } = parseHHmm(hhmm);
  if (!tz) return { hour, minute };

  const inZone = DateTime.fromObject({ hour, minute }, { zone: tz });
  if (!inZone.isValid) return { hour, minute };

  const local = inZone.toLocal();
  return { hour: local.hour, minute: local.minute };
}

export async function ensureChannelConfigured() {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(NOTIF_CHANNEL_ID, {
    name: "Prayer Reminders",
    importance: Notifications.AndroidImportance.MAX,
    bypassDnd: true,
    vibrationPattern: [0, 250, 250, 250],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    enableVibrate: true,
    showBadge: true,
  });
}

export async function fetchPrayerTimes(
  lat: number,
  lng: number,
  method = 20,
  school: 0 | 1 = 0,
) {
  const date = dateForApi();
  const url = `${process.env.EXPO_PUBLIC_PRAYER_API_URL}/timings/${date}?latitude=${lat}&longitude=${lng}&method=${method}&school=${school}`;
  const res = await fetch(url);
  const json = await res.json();
  if (!json || json.code !== 200)
    throw new Error("Failed to fetch prayer times");

  const all = json.data.timings as Record<string, string>;
  const wanted: StoredTimings = {
    Fajr: cleanHHmm(all.Fajr),
    Dhuhr: cleanHHmm(all.Dhuhr),
    Asr: cleanHHmm(all.Asr),
    Maghrib: cleanHHmm(all.Maghrib),
    Isha: cleanHHmm(all.Isha),
  };
  const tz = json.data.meta.timezone as string;

  return { timings: wanted, tz };
}

const prayerIdentifier = (name: PrayerName) => `prayer-${name}`;

export async function scheduleDailyPrayer(
  name: PrayerName,
  hhmm: string,
  tz: string,
) {
  const { hour, minute } = toDeviceLocalHourMinute(hhmm, tz);

  // Use deterministic identifier + Android MAX priority + exact-alarm daily trigger
  await Notifications.scheduleNotificationAsync({
    identifier: prayerIdentifier(name),
    content: {
      title: `Time for ${name}`,
      body: `It is now ${hhmm}. Open the app to mark your prayer as completed.`,
      sound: true,
      priority: Notifications.AndroidNotificationPriority.MAX,
      vibrate: [0, 250, 250, 250],
      data: { prayerName: name },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      channelId: NOTIF_CHANNEL_ID,
      hour,
      minute,
    },
  });
}

export async function scheduleAllPrayers(state: StoredState) {
  await ensureChannelConfigured();
  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const name of PRAYER_KEYS) {
    await scheduleDailyPrayer(name, state.timings[name], state.tz);
  }
}

export async function ensureScheduledPrayers(state: StoredState) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  if (scheduled.length !== PRAYER_KEYS.length) {
    await scheduleAllPrayers(state);
    return;
  }

  const byId = new Map(scheduled.map((req) => [req.identifier, req]));
  for (const name of PRAYER_KEYS) {
    const req = byId.get(prayerIdentifier(name));
    if (!req || !req.trigger || typeof req.trigger !== "object") {
      await scheduleAllPrayers(state);
      return;
    }

    const expected = toDeviceLocalHourMinute(state.timings[name], state.tz);
    const trigger = req.trigger as { hour?: number; minute?: number };
    if (trigger.hour !== expected.hour || trigger.minute !== expected.minute) {
      await scheduleAllPrayers(state);
      return;
    }
  }
}

const COUNTRY_METHOD_MAP: Record<string, number> = {
  SA: 4,
  ID: 20,
  MY: 17,
  SG: 11,
  AE: 8,
  EG: 5,
  PK: 1,
  US: 2,
  GB: 3,
  FR: 12,
  TR: 13,
  RU: 14,
  TN: 18,
  DZ: 19,
  MA: 21,
  JO: 23,
  KW: 9,
  QA: 10,
  IR: 7,
};

async function resolveCoordinates(existingCoords?: {
  lat: number;
  lng: number;
}): Promise<{ lat: number; lng: number }> {
  try {
    const positionPromise = Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    const loc = existingCoords
      ? await Promise.race([
          positionPromise,
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("Location timeout")), 6000),
          ),
        ])
      : await positionPromise;
    return { lat: loc.coords.latitude, lng: loc.coords.longitude };
  } catch (e) {
    const last = await Location.getLastKnownPositionAsync();
    if (last) {
      return { lat: last.coords.latitude, lng: last.coords.longitude };
    }
    if (existingCoords) {
      return existingCoords;
    }
    throw e;
  }
}

export async function refreshAndReschedule(
  method_override?: number,
  school: 0 | 1 = 0,
  onMethodNotListed?: () => void,
  existingCoords?: { lat: number; lng: number },
) {
  const { lat, lng } = await resolveCoordinates(existingCoords);

  // Preserve explicitly chosen method across day resets unless explicitly overridden
  let method = method_override ?? (await getMethodOverride());
  if (method === undefined) {
    try {
      const address = await Location.reverseGeocodeAsync({
        latitude: lat,
        longitude: lng,
      });
      const country = address[0]?.isoCountryCode;
      method = country ? (COUNTRY_METHOD_MAP[country] ?? 20) : 20;
      if (method === 20 && !country && onMethodNotListed) onMethodNotListed();
    } catch {
      method = 20;
    }
  }

  const { timings, tz } = await fetchPrayerTimes(lat, lng, method, school);

  // Preserve existing completions only if it's still the same calendar day
  const existing = await loadState();
  const today = localDateISO();
  const completed =
    existing && existing.dateISO === today ? existing.completed || {} : {};

  const state: StoredState = {
    dateISO: today,
    lat,
    lng,
    method,
    school,
    timings,
    tz,
    completed,
  };

  await saveState(state);
  await scheduleAllPrayers(state);

  return state;
}
