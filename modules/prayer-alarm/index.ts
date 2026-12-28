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

const NativePrayerAlarm =
  Platform.OS === "android"
    ? requireOptionalNativeModule<PrayerAlarmNativeModule>("PrayerAlarm")
    : null;

export function isPrayerAlarmAvailable(): boolean {
  return Platform.OS === "android" && NativePrayerAlarm !== null;
}

export async function scheduleNativeAlarm(
  id: string,
  title: string,
  hour: number,
  minute: number,
  repeatsDaily = true,
): Promise<void> {
  if (!NativePrayerAlarm) return;
  await NativePrayerAlarm.scheduleAlarm(id, title, hour, minute, repeatsDaily);
}

export async function cancelNativeAlarm(id: string): Promise<void> {
  if (!NativePrayerAlarm) return;
  await NativePrayerAlarm.cancelAlarm(id);
}

export async function cancelAllNativeAlarms(): Promise<void> {
  if (!NativePrayerAlarm) return;
  await NativePrayerAlarm.cancelAllAlarms();
}

export async function triggerTestNativeAlarm(title: string): Promise<void> {
  if (!NativePrayerAlarm) {
    throw new Error("Native alarm module requires an Android dev/release build.");
  }
  await NativePrayerAlarm.triggerTestAlarm(title);
}

export async function pickSystemRingtone(): Promise<PickRingtoneResult> {
  if (!NativePrayerAlarm) {
    throw new Error("Ringtone picker requires an Android dev/release build.");
  }
  return NativePrayerAlarm.pickSystemRingtone();
}

export async function setCustomAudioFile(
  uri: string,
  name: string,
): Promise<AlarmSoundInfo> {
  if (!NativePrayerAlarm) {
    throw new Error("Custom alarm audio requires an Android dev/release build.");
  }
  return NativePrayerAlarm.setCustomAudioFile(uri, name);
}

export async function resetAlarmSound(): Promise<AlarmSoundInfo> {
  if (!NativePrayerAlarm) {
    return { type: "default", uri: "", name: "Default System Alarm" };
  }
  return NativePrayerAlarm.resetAlarmSound();
}

export async function getAlarmSound(): Promise<AlarmSoundInfo> {
  if (!NativePrayerAlarm) {
    return { type: "default", uri: "", name: "Default System Alarm" };
  }
  return NativePrayerAlarm.getAlarmSound();
}

export async function previewAlarmSound(): Promise<void> {
  if (!NativePrayerAlarm) return;
  await NativePrayerAlarm.previewAlarmSound();
}

export async function stopPreviewAlarmSound(): Promise<void> {
  if (!NativePrayerAlarm) return;
  await NativePrayerAlarm.stopPreviewAlarmSound();
}

export async function canScheduleExactAlarms(): Promise<boolean> {
  if (!NativePrayerAlarm) return true;
  return NativePrayerAlarm.canScheduleExactAlarms();
}

export async function openExactAlarmSettings(): Promise<void> {
  if (!NativePrayerAlarm) return;
  await NativePrayerAlarm.openExactAlarmSettings();
}

export async function canUseFullScreenIntent(): Promise<boolean> {
  if (!NativePrayerAlarm) return true;
  return NativePrayerAlarm.canUseFullScreenIntent();
}

export async function openFullScreenIntentSettings(): Promise<void> {
  if (!NativePrayerAlarm) return;
  await NativePrayerAlarm.openFullScreenIntentSettings();
}
