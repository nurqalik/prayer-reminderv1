package expo.modules.prayeralarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

class PrayerAlarmReceiver : BroadcastReceiver() {
  companion object {
    const val ACTION_ALARM_TRIGGER = "expo.modules.prayeralarm.ACTION_ALARM_TRIGGER"
    const val ACTION_DISMISS = "expo.modules.prayeralarm.ACTION_DISMISS"
    const val ACTION_SNOOZE = "expo.modules.prayeralarm.ACTION_SNOOZE"
    const val ACTION_CLOSE_UI = "expo.modules.prayeralarm.ACTION_CLOSE_UI"

    const val EXTRA_ALARM_ID = "alarm_id"
    const val EXTRA_ALARM_TITLE = "alarm_title"
    const val EXTRA_ALARM_HOUR = "alarm_hour"
    const val EXTRA_ALARM_MINUTE = "alarm_minute"
    const val EXTRA_REPEATS_DAILY = "repeats_daily"

    private const val SNOOZE_MILLIS = 5 * 60 * 1000L
  }

  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      ACTION_ALARM_TRIGGER -> {
        val id = intent.getStringExtra(EXTRA_ALARM_ID) ?: "prayer-alarm"
        val title = intent.getStringExtra(EXTRA_ALARM_TITLE) ?: "Prayer"
        val hour = intent.getIntExtra(EXTRA_ALARM_HOUR, 0)
        val minute = intent.getIntExtra(EXTRA_ALARM_MINUTE, 0)
        val repeatsDaily = intent.getBooleanExtra(EXTRA_REPEATS_DAILY, false)

        if (repeatsDaily) {
          PrayerAlarmScheduler.schedule(
            context = context,
            id = id,
            title = title,
            hour = hour,
            minute = minute,
            repeatsDaily = true,
            forceNextDay = true
          )
        }

        startAlarmService(context, id, title)
      }

      ACTION_DISMISS -> {
        stopAlarmAndCloseUi(context)
      }

      ACTION_SNOOZE -> {
        val id = intent.getStringExtra(EXTRA_ALARM_ID) ?: "prayer-alarm"
        val title = intent.getStringExtra(EXTRA_ALARM_TITLE) ?: "Prayer"
        stopAlarmAndCloseUi(context)

        val baseId = id.removeSuffix("_snooze")
        PrayerAlarmScheduler.scheduleExactAt(
          context = context,
          id = "${baseId}_snooze",
          title = title,
          hour = 0,
          minute = 0,
          repeatsDaily = false,
          triggerAtMillis = System.currentTimeMillis() + SNOOZE_MILLIS
        )
      }
    }
  }

  private fun startAlarmService(context: Context, id: String, title: String) {
    val serviceIntent = Intent(context, PrayerAlarmService::class.java).apply {
      putExtra(EXTRA_ALARM_ID, id)
      putExtra(EXTRA_ALARM_TITLE, title)
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      context.startForegroundService(serviceIntent)
    } else {
      context.startService(serviceIntent)
    }
  }

  private fun stopAlarmAndCloseUi(context: Context) {
    context.stopService(Intent(context, PrayerAlarmService::class.java))
    val closeIntent = Intent(ACTION_CLOSE_UI).apply {
      setPackage(context.packageName)
    }
    context.sendBroadcast(closeIntent)
  }
}
