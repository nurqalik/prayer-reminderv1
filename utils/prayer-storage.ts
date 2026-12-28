import AsyncStorage from "@react-native-async-storage/async-storage";
import { Storage } from "expo-sqlite/kv-store";
import { Platform } from "react-native";
import { requestWidgetUpdate } from "react-native-android-widget";
import * as React from "react";
import { PrayerWidget } from "../widget/PrayerWidget";
import { NextPrayerWidget } from "../widget/NextPrayerWidget";

export const PRAYER_STORAGE_KEY = "prayer-times";
export const METHOD_OVERRIDE_KEY = "@method_override";
export const EXTRA_NOTIF_PREFS_KEY = "@extra_notif_prefs";
export const ALARM_MODE_PREFS_KEY = "@alarm_mode_prefs";
export const PRAYER_KEYS = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"] as const;

export type PrayerName = (typeof PRAYER_KEYS)[number];
export type AlarmTarget = PrayerName | "sahur" | "imsak";
export type StoredTimings = Record<PrayerName, string>;

export interface ExtraNotifPrefs {
  sahur: boolean;
  imsak: boolean;
}

export interface AlarmModePrefs {
  enabled: boolean;
  targets: Record<AlarmTarget, boolean>;
}

export const DEFAULT_ALARM_MODE_PREFS: AlarmModePrefs = {
  enabled: Platform.OS === "android",
  targets: {
    Fajr: true,
    Dhuhr: true,
    Asr: true,
    Maghrib: true,
    Isha: true,
    sahur: true,
    imsak: true,
  },
};

export interface StoredState {
  dateISO: string; // "YYYY-MM-DD" (device-local)
  lat: number;
  lng: number;
  method: number; // Aladhan method id (20 for Kemenag Indonesia)
  school: 0 | 1; // 0: Shafi, 1: Hanafi
  timings: StoredTimings; // e.g. { Maghrib: "17:32" }
  imsak?: string; // e.g. "03:56" (kept separate from primary 5-prayer schedule & widgets)
  tz: string; // e.g. "Asia/Jakarta"
  source?: "equran" | "aladhan";
  regionLabel?: string; // e.g. "Kota Bogor, Jawa Barat"
  completed?: Record<string, boolean>; // e.g. { Fajr: true }
}

export async function updatePrayerWidgets(state: StoredState) {
  if (Platform.OS !== "android") return;

  try {
    await Promise.all([
      requestWidgetUpdate({
        widgetName: "Prayer",
        renderWidget: () => React.createElement(PrayerWidget, { state }),
      }),
      requestWidgetUpdate({
        widgetName: "NextPrayer",
        renderWidget: () => React.createElement(NextPrayerWidget, { state }),
      }),
    ]);
  } catch (e) {
    console.warn("Failed to update widgets:", e);
  }
}

export async function saveState(s: StoredState) {
  const json = JSON.stringify(s);

  // 1. Sync to widget storage (primary source of truth)
  try {
    Storage.setItemSync(PRAYER_STORAGE_KEY, json);
  } catch (e) {
    console.error("Failed to save to kv-store:", e);
  }

  // 2. Keep AsyncStorage for redundancy/web if needed
  try {
    await AsyncStorage.setItem("@prayer_state", json);
  } catch (e) {
    console.error("Failed to save to AsyncStorage:", e);
  }

  // 3. Immediately update Android widgets with the exact state
  await updatePrayerWidgets(s);
}

export async function loadState(): Promise<StoredState | null> {
  try {
    const shared = Storage.getItemSync(PRAYER_STORAGE_KEY);
    if (shared) return JSON.parse(shared) as StoredState;
  } catch (e) {
    console.warn("Failed to read kv-store:", e);
  }

  try {
    const raw = await AsyncStorage.getItem("@prayer_state");
    return raw ? (JSON.parse(raw) as StoredState) : null;
  } catch (e) {
    console.warn("Failed to read AsyncStorage:", e);
    return null;
  }
}

export async function getMethodOverride(): Promise<number | undefined> {
  try {
    const syncVal = Storage.getItemSync(METHOD_OVERRIDE_KEY);
    if (syncVal !== null && syncVal !== undefined && syncVal !== "") {
      const parsed = Number(syncVal);
      if (!Number.isNaN(parsed)) return parsed;
    }
  } catch {
    // Fallback to AsyncStorage
  }

  try {
    const asyncVal = await AsyncStorage.getItem(METHOD_OVERRIDE_KEY);
    if (asyncVal !== null && asyncVal !== "") {
      const parsed = Number(asyncVal);
      if (!Number.isNaN(parsed)) {
        try {
          Storage.setItemSync(METHOD_OVERRIDE_KEY, asyncVal);
        } catch {
          // Ignore kv-store sync error
        }
        return parsed;
      }
    }
  } catch {
    // Ignore
  }

  return undefined;
}

export async function setMethodOverride(methodId: number | null): Promise<void> {
  if (methodId === null) {
    try {
      Storage.removeItemSync(METHOD_OVERRIDE_KEY);
    } catch {
      // Ignore
    }
    try {
      await AsyncStorage.removeItem(METHOD_OVERRIDE_KEY);
    } catch {
      // Ignore
    }
    return;
  }

  const val = String(methodId);
  try {
    Storage.setItemSync(METHOD_OVERRIDE_KEY, val);
  } catch {
    // Ignore
  }
  try {
    await AsyncStorage.setItem(METHOD_OVERRIDE_KEY, val);
  } catch {
    // Ignore
  }
}

export async function getExtraNotifPrefs(): Promise<ExtraNotifPrefs> {
  const defaults: ExtraNotifPrefs = { sahur: false, imsak: false };

  try {
    const syncVal = Storage.getItemSync(EXTRA_NOTIF_PREFS_KEY);
    if (syncVal) {
      const parsed = JSON.parse(syncVal);
      return {
        sahur: !!parsed?.sahur,
        imsak: !!parsed?.imsak,
      };
    }
  } catch {
    // Fallback to AsyncStorage
  }

  try {
    const asyncVal = await AsyncStorage.getItem(EXTRA_NOTIF_PREFS_KEY);
    if (asyncVal) {
      const parsed = JSON.parse(asyncVal);
      const prefs = {
        sahur: !!parsed?.sahur,
        imsak: !!parsed?.imsak,
      };
      try {
        Storage.setItemSync(EXTRA_NOTIF_PREFS_KEY, JSON.stringify(prefs));
      } catch {
        // Ignore
      }
      return prefs;
    }
  } catch {
    // Ignore
  }

  return defaults;
}

export async function setExtraNotifPrefs(prefs: ExtraNotifPrefs): Promise<void> {
  const json = JSON.stringify({
    sahur: !!prefs.sahur,
    imsak: !!prefs.imsak,
  });

  try {
    Storage.setItemSync(EXTRA_NOTIF_PREFS_KEY, json);
  } catch {
    // Ignore
  }
  try {
    await AsyncStorage.setItem(EXTRA_NOTIF_PREFS_KEY, json);
  } catch {
    // Ignore
  }
}

function normalizeAlarmPrefs(parsed: any): AlarmModePrefs {
  const t = parsed?.targets ?? {};
  return {
    enabled:
      typeof parsed?.enabled === "boolean"
        ? parsed.enabled
        : DEFAULT_ALARM_MODE_PREFS.enabled,
    targets: {
      Fajr: typeof t.Fajr === "boolean" ? t.Fajr : true,
      Dhuhr: typeof t.Dhuhr === "boolean" ? t.Dhuhr : true,
      Asr: typeof t.Asr === "boolean" ? t.Asr : true,
      Maghrib: typeof t.Maghrib === "boolean" ? t.Maghrib : true,
      Isha: typeof t.Isha === "boolean" ? t.Isha : true,
      sahur: typeof t.sahur === "boolean" ? t.sahur : true,
      imsak: typeof t.imsak === "boolean" ? t.imsak : true,
    },
  };
}

export async function getAlarmModePrefs(): Promise<AlarmModePrefs> {
  try {
    const syncVal = Storage.getItemSync(ALARM_MODE_PREFS_KEY);
    if (syncVal) {
      return normalizeAlarmPrefs(JSON.parse(syncVal));
    }
  } catch {
    // Fallback to AsyncStorage
  }

  try {
    const asyncVal = await AsyncStorage.getItem(ALARM_MODE_PREFS_KEY);
    if (asyncVal) {
      const normalized = normalizeAlarmPrefs(JSON.parse(asyncVal));
      try {
        Storage.setItemSync(ALARM_MODE_PREFS_KEY, JSON.stringify(normalized));
      } catch {
        // Ignore
      }
      return normalized;
    }
  } catch {
    // Ignore
  }

  return DEFAULT_ALARM_MODE_PREFS;
}

export async function setAlarmModePrefs(prefs: AlarmModePrefs): Promise<void> {
  const normalized = normalizeAlarmPrefs(prefs);
  const json = JSON.stringify(normalized);

  try {
    Storage.setItemSync(ALARM_MODE_PREFS_KEY, json);
  } catch {
    // Ignore
  }
  try {
    await AsyncStorage.setItem(ALARM_MODE_PREFS_KEY, json);
  } catch {
    // Ignore
  }
}

export const NOTIF_CHANNEL_ID = "prayer-reminders";
export const TASK_NAME = "PRAYER_TIMES_REFRESH";
