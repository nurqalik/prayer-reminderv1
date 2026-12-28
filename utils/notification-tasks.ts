import * as TaskManager from "expo-task-manager";
import * as Notifications from "expo-notifications";
import * as BackgroundFetch from "expo-background-fetch";
import {
  TASK_NAME,
  loadState,
  updatePrayerWidgets,
} from "./prayer-storage";
import {
  refreshAndReschedule,
  localDateISO,
  ensureScheduledPrayers,
  ensureChannelConfigured,
} from "./prayer-api";

// --------------------- Configuration ---------------------

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

// Initial setup call
ensureChannelConfigured().catch(console.warn);

// --------------------- Background Task ---------------------

TaskManager.defineTask(TASK_NAME, async () => {
  try {
    await ensureChannelConfigured();
    const stored = await loadState();
    const today = localDateISO();

    if (!stored || stored.dateISO !== today || !stored.source) {
      const updated = await refreshAndReschedule(
        undefined,
        stored?.school ?? 0,
        undefined,
        stored ? { lat: stored.lat, lng: stored.lng } : undefined,
      );
      await updatePrayerWidgets(updated);
    } else {
      await ensureScheduledPrayers(stored);
      await updatePrayerWidgets(stored);
    }

    return BackgroundFetch.BackgroundFetchResult.NewData;
  } catch (e) {
    console.log("[BG] failed:", String(e));
    return BackgroundFetch.BackgroundFetchResult.Failed;
  }
});

export async function ensureBackgroundTaskRegistered() {
  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(TASK_NAME);
    if (!isRegistered) {
      await BackgroundFetch.registerTaskAsync(TASK_NAME, {
        minimumInterval: 15 * 60, // 15 minutes for prompt day-rollover checks
        stopOnTerminate: false,
        startOnBoot: true,
      });
    }
  } catch (e) {
    console.log("[BG] register error:", String(e));
  }
}

export const ensureNotifChannel = async () => {
  await ensureChannelConfigured();
};
