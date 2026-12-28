package expo.modules.prayeralarm

import android.content.Context
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.Calendar

data class ScheduledAlarmEntry(
  val id: String,
  val title: String,
  val hour: Int,
  val minute: Int,
  val repeatsDaily: Boolean
)

data class AlarmSoundConfig(
  val type: String, // "default" | "ringtone" | "file"
  val uri: String,
  val name: String
)

object PrayerAlarmStore {
  private const val PREFS_NAME = "prayer_alarm_prefs"
  private const val KEY_ALARMS = "scheduled_alarms"
  private const val KEY_SOUND_TYPE = "sound_type"
  private const val KEY_SOUND_URI = "sound_uri"
  private const val KEY_SOUND_NAME = "sound_name"
  private const val CUSTOM_AUDIO_FILENAME = "custom_alarm_audio"

  const val DEFAULT_SOUND_NAME = "Default System Alarm"

  private fun prefs(context: Context) =
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  fun saveAlarm(context: Context, entry: ScheduledAlarmEntry) {
    val all = getAlarms(context).filterNot { it.id == entry.id }.toMutableList()
    all.add(entry)
    writeAlarms(context, all)
  }

  fun removeAlarm(context: Context, id: String) {
    val remaining = getAlarms(context).filterNot { it.id == id }
    writeAlarms(context, remaining)
  }

  fun clearAlarms(context: Context) {
    prefs(context).edit().remove(KEY_ALARMS).apply()
  }

  fun getAlarms(context: Context): List<ScheduledAlarmEntry> {
    val raw = prefs(context).getString(KEY_ALARMS, null) ?: return emptyList()
    return try {
      val arr = JSONArray(raw)
      val list = mutableListOf<ScheduledAlarmEntry>()
      for (i in 0 until arr.length()) {
        val obj = arr.getJSONObject(i)
        list.add(
          ScheduledAlarmEntry(
            id = obj.getString("id"),
            title = obj.getString("title"),
            hour = obj.getInt("hour"),
            minute = obj.getInt("minute"),
            repeatsDaily = obj.optBoolean("repeatsDaily", true)
          )
        )
      }
      list
    } catch (_: Exception) {
      emptyList()
    }
  }

  private fun writeAlarms(context: Context, entries: List<ScheduledAlarmEntry>) {
    val arr = JSONArray()
    for (entry in entries) {
      arr.put(
        JSONObject().apply {
          put("id", entry.id)
          put("title", entry.title)
          put("hour", entry.hour)
          put("minute", entry.minute)
          put("repeatsDaily", entry.repeatsDaily)
        }
      )
    }
    prefs(context).edit().putString(KEY_ALARMS, arr.toString()).apply()
  }

  fun getSoundConfig(context: Context): AlarmSoundConfig {
    val p = prefs(context)
    return AlarmSoundConfig(
      type = p.getString(KEY_SOUND_TYPE, "default") ?: "default",
      uri = p.getString(KEY_SOUND_URI, "") ?: "",
      name = p.getString(KEY_SOUND_NAME, DEFAULT_SOUND_NAME) ?: DEFAULT_SOUND_NAME
    )
  }

  fun saveSoundConfig(context: Context, config: AlarmSoundConfig) {
    prefs(context).edit()
      .putString(KEY_SOUND_TYPE, config.type)
      .putString(KEY_SOUND_URI, config.uri)
      .putString(KEY_SOUND_NAME, config.name)
      .apply()
  }

  fun getCustomAudioFile(context: Context): File =
    File(context.filesDir, CUSTOM_AUDIO_FILENAME)

  fun resetSoundConfig(context: Context): AlarmSoundConfig {
    val customFile = getCustomAudioFile(context)
    if (customFile.exists()) {
      customFile.delete()
    }
    val def = AlarmSoundConfig("default", "", DEFAULT_SOUND_NAME)
    saveSoundConfig(context, def)
    return def
  }

  fun computeNextTriggerMillis(
    hour: Int,
    minute: Int,
    forceNextDay: Boolean = false
  ): Long {
    val now = Calendar.getInstance()
    val target = Calendar.getInstance().apply {
      set(Calendar.HOUR_OF_DAY, hour)
      set(Calendar.MINUTE, minute)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
    }
    if (forceNextDay || target.timeInMillis <= now.timeInMillis) {
      target.add(Calendar.DAY_OF_YEAR, 1)
    }
    return target.timeInMillis
  }

  fun createAlarmMediaPlayer(context: Context, looping: Boolean): MediaPlayer {
    val config = getSoundConfig(context)
    val attrs = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_ALARM)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()

    fun buildPlayer(configureSource: (MediaPlayer) -> Unit): MediaPlayer {
      return MediaPlayer().apply {
        setAudioAttributes(attrs)
        isLooping = looping
        configureSource(this)
        prepare()
      }
    }

    // 1. Try user-selected custom audio file
    if (config.type == "file" && config.uri.isNotEmpty()) {
      try {
        val file = File(config.uri)
        if (file.exists() && file.length() > 0L) {
          return buildPlayer { it.setDataSource(file.absolutePath) }
        }
      } catch (_: Exception) {
        // Fall through to system default
      }
    }

    // 2. Try user-selected system ringtone URI
    if (config.type == "ringtone" && config.uri.isNotEmpty()) {
      try {
        val parsed = Uri.parse(config.uri)
        return buildPlayer { it.setDataSource(context, parsed) }
      } catch (_: Exception) {
        // Fall through to system default
      }
    }

    // 3. Fallback to default system alarm / ringtone / notification URI
    val fallbackUris = listOfNotNull(
      RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),
      RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
      RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
    )
    for (uri in fallbackUris) {
      try {
        return buildPlayer { it.setDataSource(context, uri) }
      } catch (_: Exception) {
        // Try next fallback
      }
    }

    throw IllegalStateException("No playable alarm audio URI available on device")
  }
}
