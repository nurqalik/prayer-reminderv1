import { requireOptionalNativeModule } from "expo-modules-core";
import { Platform } from "react-native";

export interface AlarmSoundInfo {
  type: "default" | "ringtone" | "file";
  uri: string;
  name: string;
}

export interface PickRingtoneResult {
  canceled: boolean;
  type?: "default" | "ringtone";
  uri?: string;
  name?: string;
}

interface PrayerAlarmNativeModule {
  scheduleAlarm(
    id: string,
    title: string,
    hour: number,
    minute: number,
    repeatsDaily: boolean,
  ): Promise<void>;
  cancelAlarm(id: string): Promise<void>;
  cancelAllAlarms(): Promise<void>;
  triggerTestAlarm(title: string): Promise<void>;
  pickSystemRingtone(): Promise<PickRingtoneResult>;
  setCustomAudioFile(uri: string, name: string): Promise<AlarmSoundInfo>;
  resetAlarmSound(): Promise<AlarmSoundInfo>;
  getAlarmSound(): Promise<AlarmSoundInfo>;
  previewAlarmSound(): Promise<void>;
  stopPreviewAlarmSound(): Promise<void>;
  canScheduleExactAlarms(): Promise<boolean>;
  openExactAlarmSettings(): Promise<void>;
  canUseFullScreenIntent(): Promise<boolean>;
  openFullScreenIntentSettings(): Promise<void>;
}

function getNativePrayerAlarm(): PrayerAlarmNativeModule | null {
  if (Platform.OS !== "android") return null;
  return requireOptionalNativeModule<PrayerAlarmNativeModule>("PrayerAlarm");
}

export function isPrayerAlarmAvailable(): boolean {
  return getNativePrayerAlarm() !== null;
}

export async function scheduleNativeAlarm(
  id: string,
  title: string,
  hour: number,
  minute: number,
  repeatsDaily = true,
): Promise<void> {
  const mod = getNativePrayerAlarm();
  if (!mod) return;
  await mod.scheduleAlarm(id, title, hour, minute, repeatsDaily);
}

export async function cancelNativeAlarm(id: string): Promise<void> {
  const mod = getNativePrayerAlarm();
  if (!mod) return;
  await mod.cancelAlarm(id);
}

export async function cancelAllNativeAlarms(): Promise<void> {
  const mod = getNativePrayerAlarm();
  if (!mod) return;
  await mod.cancelAllAlarms();
}

export async function triggerTestNativeAlarm(title: string): Promise<void> {
  const mod = getNativePrayerAlarm();
  if (!mod) {
    throw new Error("Native alarm module requires an Android dev/release build.");
  }
  await mod.triggerTestAlarm(title);
}

export async function pickSystemRingtone(): Promise<PickRingtoneResult> {
  const mod = getNativePrayerAlarm();
  if (!mod) {
    throw new Error("Ringtone picker requires an Android dev/release build.");
  }
  return mod.pickSystemRingtone();
}

export async function setCustomAudioFile(
  uri: string,
  name: string,
): Promise<AlarmSoundInfo> {
  const mod = getNativePrayerAlarm();
  if (!mod) {
    throw new Error("Custom alarm audio requires an Android dev/release build.");
  }
  return mod.setCustomAudioFile(uri, name);
}

export async function resetAlarmSound(): Promise<AlarmSoundInfo> {
  const mod = getNativePrayerAlarm();
  if (!mod) {
    return { type: "default", uri: "", name: "Default System Alarm" };
  }
  return mod.resetAlarmSound();
}

export async function getAlarmSound(): Promise<AlarmSoundInfo> {
  const mod = getNativePrayerAlarm();
  if (!mod) {
    return { type: "default", uri: "", name: "Default System Alarm" };
  }
  return mod.getAlarmSound();
}

export async function previewAlarmSound(): Promise<void> {
  const mod = getNativePrayerAlarm();
  if (!mod) return;
  await mod.previewAlarmSound();
}

export async function stopPreviewAlarmSound(): Promise<void> {
  const mod = getNativePrayerAlarm();
  if (!mod) return;
  await mod.stopPreviewAlarmSound();
}

export async function canScheduleExactAlarms(): Promise<boolean> {
  const mod = getNativePrayerAlarm();
  if (!mod) return true;
  return mod.canScheduleExactAlarms();
}

export async function openExactAlarmSettings(): Promise<void> {
  const mod = getNativePrayerAlarm();
  if (!mod) return;
  await mod.openExactAlarmSettings();
}

export async function canUseFullScreenIntent(): Promise<boolean> {
  const mod = getNativePrayerAlarm();
  if (!mod) return true;
  return mod.canUseFullScreenIntent();
}

export async function openFullScreenIntentSettings(): Promise<void> {
  const mod = getNativePrayerAlarm();
  if (!mod) return;
  await mod.openFullScreenIntentSettings();
}
