package expo.modules.prayeralarm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

class PrayerAlarmService : Service() {
  companion object {
    private const val CHANNEL_ID = "prayer_alarm_ringing"
    private const val NOTIF_ID = 7701
    private const val AUTO_STOP_MS = 5 * 60 * 1000L
  }

  private var mediaPlayer: MediaPlayer? = null
  private var wakeLock: PowerManager.WakeLock? = null
  private var vibrator: Vibrator? = null
  private var audioManager: AudioManager? = null
  private var audioFocusRequest: AudioFocusRequest? = null
  private val handler = Handler(Looper.getMainLooper())
  private val autoStopRunnable = Runnable { stopSelf() }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val alarmId = intent?.getStringExtra(PrayerAlarmReceiver.EXTRA_ALARM_ID) ?: "prayer-alarm"
    val alarmTitle = intent?.getStringExtra(PrayerAlarmReceiver.EXTRA_ALARM_TITLE) ?: "Prayer"

    stopPlaybackOnly()
    acquireWakeLock()
    ensureChannel()

    val notification = buildNotification(alarmId, alarmTitle)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(
        NOTIF_ID,
        notification,
        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
      )
    } else {
      startForeground(NOTIF_ID, notification)
    }

    startAlarmAudio()
    startVibration()

    handler.removeCallbacks(autoStopRunnable)
    handler.postDelayed(autoStopRunnable, AUTO_STOP_MS)

    return START_NOT_STICKY
  }

  override fun onDestroy() {
    handler.removeCallbacks(autoStopRunnable)
    stopPlaybackOnly()
    releaseWakeLock()
    val closeIntent = Intent(PrayerAlarmReceiver.ACTION_CLOSE_UI).apply {
      setPackage(packageName)
    }
    sendBroadcast(closeIntent)
    super.onDestroy()
  }

  private fun ensureChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (nm.getNotificationChannel(CHANNEL_ID) != null) return

    val channel = NotificationChannel(
      CHANNEL_ID,
      "Prayer Alarms",
      NotificationManager.IMPORTANCE_HIGH
    ).apply {
      description = "Full-screen alarm alerts"
      setSound(null, null)
      enableVibration(false)
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      setBypassDnd(true)
    }
    nm.createNotificationChannel(channel)
  }

  private fun buildNotification(alarmId: String, alarmTitle: String): Notification {
    val fullScreenIntent = Intent(this, PrayerAlarmActivity::class.java).apply {
      addFlags(
        Intent.FLAG_ACTIVITY_NEW_TASK or
          Intent.FLAG_ACTIVITY_SINGLE_TOP or
          Intent.FLAG_ACTIVITY_CLEAR_TOP
      )
      putExtra(PrayerAlarmReceiver.EXTRA_ALARM_ID, alarmId)
      putExtra(PrayerAlarmReceiver.EXTRA_ALARM_TITLE, alarmTitle)
    }
    val fullScreenPi = PendingIntent.getActivity(
      this,
      9001,
      fullScreenIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val dismissIntent = Intent(this, PrayerAlarmReceiver::class.java).apply {
      action = PrayerAlarmReceiver.ACTION_DISMISS
      putExtra(PrayerAlarmReceiver.EXTRA_ALARM_ID, alarmId)
    }
    val dismissPi = PendingIntent.getBroadcast(
      this,
      9002,
      dismissIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val snoozeIntent = Intent(this, PrayerAlarmReceiver::class.java).apply {
      action = PrayerAlarmReceiver.ACTION_SNOOZE
      putExtra(PrayerAlarmReceiver.EXTRA_ALARM_ID, alarmId)
      putExtra(PrayerAlarmReceiver.EXTRA_ALARM_TITLE, alarmTitle)
    }
    val snoozePi = PendingIntent.getBroadcast(
      this,
      9003,
      snoozeIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val smallIcon = if (applicationInfo.icon != 0) {
      applicationInfo.icon
    } else {
      android.R.drawable.ic_lock_idle_alarm
    }

    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this).setPriority(Notification.PRIORITY_MAX)
    }

    return builder
      .setSmallIcon(smallIcon)
      .setContentTitle(alarmTitle)
      .setCategory(Notification.CATEGORY_ALARM)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setAutoCancel(false)
      .setContentIntent(fullScreenPi)
      .setFullScreenIntent(fullScreenPi, true)
      .addAction(
        Notification.Action.Builder(
          null as android.graphics.drawable.Icon?,
          "Dismiss",
          dismissPi
        ).build()
      )
      .addAction(
        Notification.Action.Builder(
          null as android.graphics.drawable.Icon?,
          "Snooze 5m",
          snoozePi
        ).build()
      )
      .build()
  }

  private fun startAlarmAudio() {
    requestAlarmAudioFocus()
    try {
      mediaPlayer = PrayerAlarmStore.createAlarmMediaPlayer(this, looping = true).apply {
        start()
      }
    } catch (_: Exception) {
      // Vibration & lockscreen UI still active if device lacks audio output
    }
  }

  private fun startVibration() {
    vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
    } else {
      @Suppress("DEPRECATION")
      getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
    }

    val pattern = longArrayOf(0L, 600L, 450L)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val effect = VibrationEffect.createWaveform(pattern, 0)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        val attrs = android.os.VibrationAttributes.Builder()
          .setUsage(android.os.VibrationAttributes.USAGE_ALARM)
          .build()
        vibrator?.vibrate(effect, attrs)
      } else {
        @Suppress("DEPRECATION")
        val attrs = AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_ALARM)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build()
        @Suppress("DEPRECATION")
        vibrator?.vibrate(effect, attrs)
      }
    } else {
      @Suppress("DEPRECATION")
      vibrator?.vibrate(pattern, 0)
    }
  }

  private fun stopPlaybackOnly() {
    try {
      mediaPlayer?.stop()
    } catch (_: Exception) {}
    try {
      mediaPlayer?.release()
    } catch (_: Exception) {}
    mediaPlayer = null

    try {
      vibrator?.cancel()
    } catch (_: Exception) {}
    vibrator = null

    abandonAlarmAudioFocus()
  }

  private fun requestAlarmAudioFocus() {
    val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
    audioManager = am
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val attrs = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_ALARM)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build()
      val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
        .setAudioAttributes(attrs)
        .setAcceptsDelayedFocusGain(false)
        .build()
      audioFocusRequest = req
      am.requestAudioFocus(req)
    } else {
      @Suppress("DEPRECATION")
      am.requestAudioFocus(null, AudioManager.STREAM_ALARM, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
    }
  }

  private fun abandonAlarmAudioFocus() {
    val am = audioManager ?: return
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      audioFocusRequest?.let { am.abandonAudioFocusRequest(it) }
      audioFocusRequest = null
    } else {
      @Suppress("DEPRECATION")
      am.abandonAudioFocus(null)
    }
  }

  private fun acquireWakeLock() {
    if (wakeLock?.isHeld == true) return
    val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
    wakeLock = pm.newWakeLock(
      PowerManager.PARTIAL_WAKE_LOCK,
      "prayerreminder:alarm_wakelock"
    ).apply {
      acquire(AUTO_STOP_MS + 30_000L)
    }
  }

  private fun releaseWakeLock() {
    try {
      if (wakeLock?.isHeld == true) {
        wakeLock?.release()
      }
    } catch (_: Exception) {}
    wakeLock = null
  }
}
