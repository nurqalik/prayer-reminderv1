import AsyncStorage from "@react-native-async-storage/async-storage";
import { Storage } from "expo-sqlite/kv-store";
import { Platform } from "react-native";
import { requestWidgetUpdate } from "react-native-android-widget";
import * as React from "react";
import { PrayerWidget } from "../widget/PrayerWidget";
import { NextPrayerWidget } from "../widget/NextPrayerWidget";

export const PRAYER_STORAGE_KEY = "prayer-times";
export const METHOD_OVERRIDE_KEY = "@method_override";
export const PRAYER_KEYS = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"] as const;

export type PrayerName = (typeof PRAYER_KEYS)[number];
export type StoredTimings = Record<PrayerName, string>;

export interface StoredState {
  dateISO: string; // "YYYY-MM-DD" (device-local)
  lat: number;
  lng: number;
  method: number; // Aladhan method id
  school: 0 | 1; // 0: Shafi, 1: Hanafi
  timings: StoredTimings; // e.g. { Maghrib: "17:32" }
  tz: string; // e.g. "Asia/Jakarta"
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

export const NOTIF_CHANNEL_ID = "prayer-reminders";
export const TASK_NAME = "PRAYER_TIMES_REFRESH";
