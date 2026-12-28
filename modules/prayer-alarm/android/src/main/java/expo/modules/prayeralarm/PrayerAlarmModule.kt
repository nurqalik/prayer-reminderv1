package expo.modules.prayeralarm

import android.app.Activity
import android.app.AlarmManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.FileOutputStream

private const val RINGTONE_PICKER_REQUEST_CODE = 8412

class PrayerAlarmModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private var pendingRingtonePromise: Promise? = null
  private var previewPlayer: MediaPlayer? = null

  override fun definition() = ModuleDefinition {
    Name("PrayerAlarm")

    AsyncFunction("scheduleAlarm") { id: String, title: String, hour: Int, minute: Int, repeatsDaily: Boolean ->
      PrayerAlarmScheduler.schedule(context, id, title, hour, minute, repeatsDaily)
    }

    AsyncFunction("cancelAlarm") { id: String ->
      PrayerAlarmScheduler.cancel(context, id)
    }

    AsyncFunction("cancelAllAlarms") {
      PrayerAlarmScheduler.cancelAll(context)
    }

    AsyncFunction("triggerTestAlarm") { title: String ->
      val serviceIntent = Intent(context, PrayerAlarmService::class.java).apply {
        putExtra(PrayerAlarmReceiver.EXTRA_ALARM_ID, "test-alarm")
        putExtra(PrayerAlarmReceiver.EXTRA_ALARM_TITLE, title)
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        context.startForegroundService(serviceIntent)
      } else {
        context.startService(serviceIntent)
      }
    }

    AsyncFunction("pickSystemRingtone") { promise: Promise ->
      if (pendingRingtonePromise != null) {
        promise.reject("PICK_IN_PROGRESS", "Ringtone picker is already open", null)
        return@AsyncFunction
      }
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("NO_ACTIVITY", "Current activity is unavailable", null)
        return@AsyncFunction
      }

      pendingRingtonePromise = promise
      val current = PrayerAlarmStore.getSoundConfig(context)
      val existingUri = if (current.type == "ringtone" && current.uri.isNotEmpty()) {
        Uri.parse(current.uri)
      } else {
        RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
      }

      val intent = Intent(RingtoneManager.ACTION_RINGTONE_PICKER).apply {
        putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, RingtoneManager.TYPE_ALL)
        putExtra(RingtoneManager.EXTRA_RINGTONE_TITLE, "Select Alarm Sound")
        putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, true)
        putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, false)
        putExtra(RingtoneManager.EXTRA_RINGTONE_EXISTING_URI, existingUri)
      }
      try {
        activity.startActivityForResult(intent, RINGTONE_PICKER_REQUEST_CODE)
      } catch (e: Exception) {
        pendingRingtonePromise = null
        promise.reject("PICKER_UNAVAILABLE", e.message ?: "Ringtone picker unavailable", e)
      }
    }

    AsyncFunction("setCustomAudioFile") { uriString: String, displayName: String ->
      val sourceUri = Uri.parse(uriString)
      val destFile = PrayerAlarmStore.getCustomAudioFile(context)

      val inputStream = if (sourceUri.scheme == "file" && sourceUri.path != null) {
        java.io.File(sourceUri.path!!).inputStream()
      } else {
        context.contentResolver.openInputStream(sourceUri)
      }

      inputStream.use { input ->
        if (input == null) {
          throw IllegalStateException("Could not open selected audio file")
        }
        FileOutputStream(destFile).use { output ->
          input.copyTo(output)
        }
      }

      if (!destFile.exists() || destFile.length() == 0L) {
        throw IllegalStateException("Selected audio file is empty")
      }

      val cleanName = displayName.ifBlank { "Custom Audio" }
      val config = AlarmSoundConfig(
        type = "file",
        uri = destFile.absolutePath,
        name = cleanName
      )
      PrayerAlarmStore.saveSoundConfig(context, config)
      mapOf(
        "type" to config.type,
        "uri" to config.uri,
        "name" to config.name
      )
    }

    AsyncFunction("resetAlarmSound") {
      val def = PrayerAlarmStore.resetSoundConfig(context)
      mapOf(
        "type" to def.type,
        "uri" to def.uri,
        "name" to def.name
      )
    }

    AsyncFunction("getAlarmSound") {
      val config = PrayerAlarmStore.getSoundConfig(context)
      mapOf(
        "type" to config.type,
        "uri" to config.uri,
        "name" to config.name
      )
    }

    AsyncFunction("previewAlarmSound") {
      stopPreviewInternal()
      previewPlayer = PrayerAlarmStore.createAlarmMediaPlayer(context, looping = false).apply {
        setOnCompletionListener { stopPreviewInternal() }
        start()
      }
    }

    AsyncFunction("stopPreviewAlarmSound") {
      stopPreviewInternal()
    }

    AsyncFunction("canScheduleExactAlarms") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        am.canScheduleExactAlarms()
      } else {
        true
      }
    }

    AsyncFunction("openExactAlarmSettings") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val intent = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM).apply {
          data = Uri.parse("package:${context.packageName}")
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
      }
    }

    AsyncFunction("canUseFullScreenIntent") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.canUseFullScreenIntent()
      } else {
        true
      }
    }

    AsyncFunction("openFullScreenIntentSettings") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        val intent = Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT).apply {
          data = Uri.parse("package:${context.packageName}")
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
      }
    }

    OnActivityResult { _, (requestCode, resultCode, data) ->
      if (requestCode != RINGTONE_PICKER_REQUEST_CODE || pendingRingtonePromise == null) {
        return@OnActivityResult
      }
      val promise = pendingRingtonePromise!!
      pendingRingtonePromise = null

      if (resultCode != Activity.RESULT_OK) {
        promise.resolve(mapOf("canceled" to true))
        return@OnActivityResult
      }

      val pickedUri: Uri? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        data?.getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI, Uri::class.java)
      } else {
        @Suppress("DEPRECATION")
        data?.getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI)
      }

      if (pickedUri == null) {
        val def = PrayerAlarmStore.resetSoundConfig(context)
        promise.resolve(
          mapOf(
            "canceled" to false,
            "type" to def.type,
            "uri" to def.uri,
            "name" to def.name
          )
        )
        return@OnActivityResult
      }

      val ringtoneTitle = try {
        RingtoneManager.getRingtone(context, pickedUri)?.getTitle(context)
      } catch (_: Exception) {
        null
      } ?: "System Ringtone"

      val config = AlarmSoundConfig(
        type = "ringtone",
        uri = pickedUri.toString(),
        name = ringtoneTitle
      )
      PrayerAlarmStore.saveSoundConfig(context, config)
      promise.resolve(
        mapOf(
          "canceled" to false,
          "type" to config.type,
          "uri" to config.uri,
          "name" to config.name
        )
      )
    }

    OnDestroy {
      stopPreviewInternal()
    }
  }

  private fun stopPreviewInternal() {
    try {
      previewPlayer?.stop()
    } catch (_: Exception) {}
    try {
      previewPlayer?.release()
    } catch (_: Exception) {}
    previewPlayer = null
  }
}
