package expo.modules.prayeralarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build

object PrayerAlarmScheduler {
  fun schedule(
    context: Context,
    id: String,
    title: String,
    hour: Int,
    minute: Int,
    repeatsDaily: Boolean,
    forceNextDay: Boolean = false
  ) {
    val triggerAtMillis =
      PrayerAlarmStore.computeNextTriggerMillis(hour, minute, forceNextDay)

    if (repeatsDaily) {
      PrayerAlarmStore.saveAlarm(
        context,
        ScheduledAlarmEntry(
          id = id,
          title = title,
          hour = hour,
          minute = minute,
          repeatsDaily = true
        )
      )
    }

    scheduleExactAt(
      context = context,
      id = id,
      title = title,
      hour = hour,
      minute = minute,
      repeatsDaily = repeatsDaily,
      triggerAtMillis = triggerAtMillis
    )
  }

  fun scheduleExactAt(
    context: Context,
    id: String,
    title: String,
    hour: Int,
    minute: Int,
    repeatsDaily: Boolean,
    triggerAtMillis: Long
  ) {
    val alarmManager =
      context.getSystemService(Context.ALARM_SERVICE) as AlarmManager

    val operation = buildTriggerPendingIntent(
      context = context,
      id = id,
      title = title,
      hour = hour,
      minute = minute,
      repeatsDaily = repeatsDaily
    )

    val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
      ?: Intent(context, PrayerAlarmActivity::class.java)
    val showIntent = PendingIntent.getActivity(
      context,
      requestCodeFor(id),
      launchIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    try {
      val info = AlarmManager.AlarmClockInfo(triggerAtMillis, showIntent)
      alarmManager.setAlarmClock(info, operation)
    } catch (_: SecurityException) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        alarmManager.setAndAllowWhileIdle(
          AlarmManager.RTC_WAKEUP,
          triggerAtMillis,
          operation
        )
      } else {
        alarmManager.set(AlarmManager.RTC_WAKEUP, triggerAtMillis, operation)
      }
    }
  }

  fun cancel(context: Context, id: String) {
    PrayerAlarmStore.removeAlarm(context, id)
    cancelPendingOnly(context, id)
    cancelPendingOnly(context, "${id}_snooze")
  }

  fun cancelAll(context: Context) {
    val existing = PrayerAlarmStore.getAlarms(context)
    for (entry in existing) {
      cancelPendingOnly(context, entry.id)
      cancelPendingOnly(context, "${entry.id}_snooze")
    }
    PrayerAlarmStore.clearAlarms(context)
  }

  fun rescheduleAll(context: Context) {
    val entries = PrayerAlarmStore.getAlarms(context)
    for (entry in entries) {
      if (entry.repeatsDaily) {
        schedule(
          context = context,
          id = entry.id,
          title = entry.title,
          hour = entry.hour,
          minute = entry.minute,
          repeatsDaily = true,
          forceNextDay = false
        )
      }
    }
  }

  private fun cancelPendingOnly(context: Context, id: String) {
    val alarmManager =
      context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val intent = Intent(context, PrayerAlarmReceiver::class.java).apply {
      action = PrayerAlarmReceiver.ACTION_ALARM_TRIGGER
    }
    val pi = PendingIntent.getBroadcast(
      context,
      requestCodeFor(id),
      intent,
      PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
    )
    if (pi != null) {
      alarmManager.cancel(pi)
      pi.cancel()
    }
  }

  private fun buildTriggerPendingIntent(
    context: Context,
    id: String,
    title: String,
    hour: Int,
    minute: Int,
    repeatsDaily: Boolean
  ): PendingIntent {
    val intent = Intent(context, PrayerAlarmReceiver::class.java).apply {
      action = PrayerAlarmReceiver.ACTION_ALARM_TRIGGER
      putExtra(PrayerAlarmReceiver.EXTRA_ALARM_ID, id)
      putExtra(PrayerAlarmReceiver.EXTRA_ALARM_TITLE, title)
      putExtra(PrayerAlarmReceiver.EXTRA_ALARM_HOUR, hour)
      putExtra(PrayerAlarmReceiver.EXTRA_ALARM_MINUTE, minute)
      putExtra(PrayerAlarmReceiver.EXTRA_REPEATS_DAILY, repeatsDaily)
    }
    return PendingIntent.getBroadcast(
      context,
      requestCodeFor(id),
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  private fun requestCodeFor(id: String): Int =
    (id.hashCode() and 0x7FFFFFFF)
}
