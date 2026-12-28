import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import { DateTime } from "luxon";
import { Platform } from "react-native";
import {
  StoredState,
  StoredTimings,
  PrayerName,
  AlarmTarget,
  AlarmModePrefs,
  PRAYER_KEYS,
  NOTIF_CHANNEL_ID,
  ExtraNotifPrefs,
  saveState,
  loadState,
  getMethodOverride,
  getExtraNotifPrefs,
  getAlarmModePrefs,
} from "./prayer-storage";
import { fetchEquranPrayerTimes } from "./equran-api";
import {
  isPrayerAlarmAvailable,
  scheduleNativeAlarm,
  cancelNativeAlarm,
  cancelAllNativeAlarms,
} from "@/modules/prayer-alarm";

const EQURAN_ALARM_LABELS: Record<AlarmTarget, string> = {
  Fajr: "Subuh",
  Dhuhr: "Dzuhur",
  Asr: "Ashar",
  Maghrib: "Maghrib",
  Isha: "Isya",
  sahur: "Sahur",
  imsak: "Imsak",
};

const DEFAULT_ALARM_LABELS: Record<AlarmTarget, string> = {
  Fajr: "Fajr",
  Dhuhr: "Dhuhr",
  Asr: "Asr",
  Maghrib: "Maghrib",
  Isha: "Isha",
  sahur: "Sahur",
  imsak: "Imsak",
};

export function getAlarmDisplayName(
  target: AlarmTarget,
  source?: "equran" | "aladhan",
): string {
  return source === "equran"
    ? EQURAN_ALARM_LABELS[target]
    : DEFAULT_ALARM_LABELS[target];
}

function shouldUseNativeAlarm(
  alarmPrefs: AlarmModePrefs,
  target: AlarmTarget,
): boolean {
  return (
    Platform.OS === "android" &&
    isPrayerAlarmAvailable() &&
    alarmPrefs.enabled &&
    !!alarmPrefs.targets[target]
  );
}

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

/**
 * Returns HH:mm exactly 1 hour before the given Imsak time.
 */
export function computeSahurTime(imsakHHmm: string): string {
  const { hour, minute } = parseHHmm(imsakHHmm);
  return DateTime.fromObject({ hour, minute }, { zone: "UTC" })
    .minus({ hours: 1 })
    .toFormat("HH:mm");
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
): Promise<{ timings: StoredTimings; imsak?: string; tz: string }> {
  const date = dateForApi();
  const url = `${process.env.EXPO_PUBLIC_PRAYER_API_URL}/timings/${date}?latitude=${lat}&longitude=${lng}&method=${method}&school=${school}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch prayer times (HTTP ${res.status})`);
  }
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
  const imsak = all.Imsak ? cleanHHmm(all.Imsak) : undefined;
  const tz = json.data.meta.timezone as string;

  return { timings: wanted, imsak, tz };
}

const prayerIdentifier = (name: PrayerName) => `prayer-${name}`;

export const EXTRA_NOTIF_IDS = {
  sahur: "prayer-sahur",
  imsak: "prayer-imsak",
} as const;

async function scheduleExactDailyNotif(
  identifier: string,
  title: string,
  body: string,
  hhmm: string,
  tz: string,
  data: Record<string, unknown>,
) {
  const { hour, minute } = toDeviceLocalHourMinute(hhmm, tz);

  await Notifications.scheduleNotificationAsync({
    identifier,
    content: {
      title,
      body,
      sound: true,
      priority: Notifications.AndroidNotificationPriority.MAX,
      vibrate: [0, 250, 250, 250],
      data,
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      channelId: NOTIF_CHANNEL_ID,
      hour,
      minute,
    },
  });
}

export async function scheduleDailyPrayer(
  name: PrayerName,
  hhmm: string,
  tz: string,
) {
  await scheduleExactDailyNotif(
    prayerIdentifier(name),
    `Time for ${name}`,
    `It is now ${hhmm}. Open the app to mark your prayer as completed.`,
    hhmm,
    tz,
    { prayerName: name },
  );
}

export async function syncExtraNotifications(
  state: StoredState,
  prefsOverride?: ExtraNotifPrefs,
  alarmPrefsOverride?: AlarmModePrefs,
) {
  await ensureChannelConfigured();
  const [prefs, alarmPrefs] = await Promise.all([
    prefsOverride ? Promise.resolve(prefsOverride) : getExtraNotifPrefs(),
    alarmPrefsOverride
      ? Promise.resolve(alarmPrefsOverride)
      : getAlarmModePrefs(),
  ]);

  if (prefs.sahur && state.imsak) {
    const sahurTime = computeSahurTime(state.imsak);
    if (shouldUseNativeAlarm(alarmPrefs, "sahur")) {
      const { hour, minute } = toDeviceLocalHourMinute(sahurTime, state.tz);
      await Notifications.cancelScheduledNotificationAsync(
        EXTRA_NOTIF_IDS.sahur,
      ).catch(() => {});
      await scheduleNativeAlarm(
        EXTRA_NOTIF_IDS.sahur,
        getAlarmDisplayName("sahur", state.source),
        hour,
        minute,
        true,
      );
    } else {
      await cancelNativeAlarm(EXTRA_NOTIF_IDS.sahur).catch(() => {});
      await scheduleExactDailyNotif(
        EXTRA_NOTIF_IDS.sahur,
        "Time for Sahur",
        `It is ${sahurTime} — 1 hour before Imsak (${state.imsak}).`,
        sahurTime,
        state.tz,
        { extraType: "sahur" },
      );
    }
  } else {
    await cancelNativeAlarm(EXTRA_NOTIF_IDS.sahur).catch(() => {});
    await Notifications.cancelScheduledNotificationAsync(
      EXTRA_NOTIF_IDS.sahur,
    ).catch(() => {});
  }

  if (prefs.imsak && state.imsak) {
    if (shouldUseNativeAlarm(alarmPrefs, "imsak")) {
      const { hour, minute } = toDeviceLocalHourMinute(state.imsak, state.tz);
      await Notifications.cancelScheduledNotificationAsync(
        EXTRA_NOTIF_IDS.imsak,
      ).catch(() => {});
      await scheduleNativeAlarm(
        EXTRA_NOTIF_IDS.imsak,
        getAlarmDisplayName("imsak", state.source),
        hour,
        minute,
        true,
      );
    } else {
      await cancelNativeAlarm(EXTRA_NOTIF_IDS.imsak).catch(() => {});
      await scheduleExactDailyNotif(
        EXTRA_NOTIF_IDS.imsak,
        "Time for Imsak",
        `It is now ${state.imsak}. Pre-dawn Imsak time has begun.`,
        state.imsak,
        state.tz,
        { extraType: "imsak" },
      );
    }
  } else {
    await cancelNativeAlarm(EXTRA_NOTIF_IDS.imsak).catch(() => {});
    await Notifications.cancelScheduledNotificationAsync(
      EXTRA_NOTIF_IDS.imsak,
    ).catch(() => {});
  }
}

export async function scheduleAllPrayers(
  state: StoredState,
  alarmPrefsOverride?: AlarmModePrefs,
) {
  await ensureChannelConfigured();
  const alarmPrefs = alarmPrefsOverride ?? (await getAlarmModePrefs());

  await Notifications.cancelAllScheduledNotificationsAsync();
  await cancelAllNativeAlarms().catch(() => {});

  for (const name of PRAYER_KEYS) {
    if (shouldUseNativeAlarm(alarmPrefs, name)) {
      const { hour, minute } = toDeviceLocalHourMinute(
        state.timings[name],
        state.tz,
      );
      await scheduleNativeAlarm(
        prayerIdentifier(name),
        getAlarmDisplayName(name, state.source),
        hour,
        minute,
        true,
      );
    } else {
      await scheduleDailyPrayer(name, state.timings[name], state.tz);
    }
  }
  await syncExtraNotifications(state, undefined, alarmPrefs);
}

function triggerMatches(
  req: Notifications.NotificationRequest | undefined,
  hhmm: string,
  tz: string,
): boolean {
  if (!req || !req.trigger || typeof req.trigger !== "object") return false;
  const expected = toDeviceLocalHourMinute(hhmm, tz);
  const trigger = req.trigger as { hour?: number; minute?: number };
  return trigger.hour === expected.hour && trigger.minute === expected.minute;
}

export async function ensureScheduledPrayers(state: StoredState) {
  const [scheduled, extraPrefs, alarmPrefs] = await Promise.all([
    Notifications.getAllScheduledNotificationsAsync(),
    getExtraNotifPrefs(),
    getAlarmModePrefs(),
  ]);

  const byId = new Map(scheduled.map((req) => [req.identifier, req]));

  // Verify the 5 primary prayers (native alarm vs expo notification)
  for (const name of PRAYER_KEYS) {
    const usesAlarm = shouldUseNativeAlarm(alarmPrefs, name);
    const notifReq = byId.get(prayerIdentifier(name));
    if (usesAlarm) {
      if (notifReq) {
        await scheduleAllPrayers(state, alarmPrefs);
        return;
      }
      const { hour, minute } = toDeviceLocalHourMinute(
        state.timings[name],
        state.tz,
      );
      await scheduleNativeAlarm(
        prayerIdentifier(name),
        getAlarmDisplayName(name, state.source),
        hour,
        minute,
        true,
      );
    } else if (!triggerMatches(notifReq, state.timings[name], state.tz)) {
      await scheduleAllPrayers(state, alarmPrefs);
      return;
    }
  }

  // Verify the 2 optional extra reminders (Sahur & Imsak)
  const sahurScheduled = byId.get(EXTRA_NOTIF_IDS.sahur);
  const imsakScheduled = byId.get(EXTRA_NOTIF_IDS.imsak);

  const sahurUsesAlarm = shouldUseNativeAlarm(alarmPrefs, "sahur");
  const imsakUsesAlarm = shouldUseNativeAlarm(alarmPrefs, "imsak");

  const sahurNeedsSync =
    extraPrefs.sahur && state.imsak
      ? sahurUsesAlarm
        ? true
        : !triggerMatches(sahurScheduled, computeSahurTime(state.imsak), state.tz)
      : !!sahurScheduled;

  const imsakNeedsSync =
    extraPrefs.imsak && state.imsak
      ? imsakUsesAlarm
        ? true
        : !triggerMatches(imsakScheduled, state.imsak, state.tz)
      : !!imsakScheduled;

  if (sahurNeedsSync || imsakNeedsSync) {
    await syncExtraNotifications(state, extraPrefs, alarmPrefs);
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

  let address: Location.LocationGeocodedAddress | undefined;
  try {
    const results = await Location.reverseGeocodeAsync({
      latitude: lat,
      longitude: lng,
    });
    address = results[0];
  } catch {
    address = undefined;
  }

  const country = address?.isoCountryCode;
  const isIndonesia =
    country === "ID" || address?.country?.toLowerCase() === "indonesia";

  // Preserve explicitly chosen method across day resets unless explicitly overridden
  const explicitMethod = method_override ?? (await getMethodOverride());

  let timings: StoredTimings;
  let imsak: string | undefined;
  let tz: string;
  let method: number;
  let source: "equran" | "aladhan" = "aladhan";
  let regionLabel: string | undefined;

  // Migrate Indonesia users to equran.id when using default / Kemenag (method 20)
  const shouldUseEquran =
    isIndonesia && (explicitMethod === undefined || explicitMethod === 20);

  if (shouldUseEquran && address) {
    try {
      const eq = await fetchEquranPrayerTimes(address);
      timings = eq.timings;
      imsak = eq.imsak;
      tz = eq.tz;
      method = 20;
      source = "equran";
      regionLabel = `${eq.kabkota}, ${eq.provinsi}`;
    } catch (err) {
      console.warn(
        "[PrayerAPI] equran.id failed, falling back to Aladhan:",
        err,
      );
      method = 20;
      const aladhan = await fetchPrayerTimes(lat, lng, method, school);
      timings = aladhan.timings;
      imsak = aladhan.imsak;
      tz = aladhan.tz;
      regionLabel =
        address?.city || address?.subregion || address?.region || undefined;
    }
  } else {
    if (explicitMethod !== undefined) {
      method = explicitMethod;
    } else {
      method = country ? (COUNTRY_METHOD_MAP[country] ?? 20) : 20;
      if (method === 20 && !country && onMethodNotListed) onMethodNotListed();
    }

    const aladhan = await fetchPrayerTimes(lat, lng, method, school);
    timings = aladhan.timings;
    imsak = aladhan.imsak;
    tz = aladhan.tz;
    regionLabel =
      address?.city || address?.subregion || address?.region || undefined;
  }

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
    imsak,
    tz,
    source,
    regionLabel,
    completed,
  };

  await saveState(state);
  await scheduleAllPrayers(state);

  return state;
}
