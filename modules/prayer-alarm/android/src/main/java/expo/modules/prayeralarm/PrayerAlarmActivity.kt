package expo.modules.prayeralarm

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

class PrayerAlarmActivity : Activity() {
  private lateinit var titleView: TextView
  private var alarmId: String = "prayer-alarm"
  private var alarmTitle: String = "Prayer"

  private val closeReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
      if (intent?.action == PrayerAlarmReceiver.ACTION_CLOSE_UI) {
        finishAndRemoveTaskSafely()
      }
    }
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    configureLockscreenWindow()

    alarmId = intent.getStringExtra(PrayerAlarmReceiver.EXTRA_ALARM_ID) ?: "prayer-alarm"
    alarmTitle = intent.getStringExtra(PrayerAlarmReceiver.EXTRA_ALARM_TITLE) ?: "Prayer"

    setContentView(buildMinimalAlarmView())
    registerCloseReceiver()
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    alarmId = intent.getStringExtra(PrayerAlarmReceiver.EXTRA_ALARM_ID) ?: "prayer-alarm"
    alarmTitle = intent.getStringExtra(PrayerAlarmReceiver.EXTRA_ALARM_TITLE) ?: "Prayer"
    if (::titleView.isInitialized) {
      titleView.text = alarmTitle
    }
  }

  override fun onDestroy() {
    try {
      unregisterReceiver(closeReceiver)
    } catch (_: Exception) {}
    super.onDestroy()
  }

  @Deprecated("Deprecated in Java")
  override fun onBackPressed() {
    // Require explicit Dismiss or Snooze so accidental back gestures don't leave UI orphaned
  }

  private fun configureLockscreenWindow() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else {
      @Suppress("DEPRECATION")
      window.addFlags(
        WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
          WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
      )
    }
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    window.statusBarColor = Color.parseColor("#09090B")
    window.navigationBarColor = Color.parseColor("#09090B")
  }

  private fun buildMinimalAlarmView(): LinearLayout {
    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setBackgroundColor(Color.parseColor("#09090B"))
      gravity = Gravity.CENTER_HORIZONTAL
      setPadding(dp(28), dp(64), dp(28), dp(48))
      layoutParams = ViewGroup.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.MATCH_PARENT
      )
    }

    // Center section: ONLY the alarm name
    val centerWrap = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        0,
        1f
      )
    }

    titleView = TextView(this).apply {
      text = alarmTitle
      setTextColor(Color.parseColor("#FAFAFA"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 48f)
      typeface = Typeface.DEFAULT_BOLD
      letterSpacing = -0.02f
      gravity = Gravity.CENTER
    }
    centerWrap.addView(titleView)
    root.addView(centerWrap)

    // Bottom action controls
    val actionsWrap = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT
      )
    }

    val dismissBtn = Button(this).apply {
      text = "Dismiss"
      isAllCaps = false
      setTextColor(Color.parseColor("#09090B"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
      typeface = Typeface.DEFAULT_BOLD
      background = GradientDrawable().apply {
        setColor(Color.parseColor("#FAFAFA"))
        cornerRadius = dp(999).toFloat()
      }
      stateListAnimator = null
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        dp(56)
      ).apply {
        bottomMargin = dp(12)
      }
      setOnClickListener {
        sendActionBroadcast(PrayerAlarmReceiver.ACTION_DISMISS)
        finishAndRemoveTaskSafely()
      }
    }

    val snoozeBtn = Button(this).apply {
      text = "Snooze 5m"
      isAllCaps = false
      setTextColor(Color.parseColor("#A1A1AA"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
      typeface = Typeface.DEFAULT_BOLD
      background = GradientDrawable().apply {
        setColor(Color.parseColor("#18181B"))
        setStroke(dp(1), Color.parseColor("#27272A"))
        cornerRadius = dp(999).toFloat()
      }
      stateListAnimator = null
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        dp(50)
      )
      setOnClickListener {
        sendActionBroadcast(PrayerAlarmReceiver.ACTION_SNOOZE)
        finishAndRemoveTaskSafely()
      }
    }

    actionsWrap.addView(dismissBtn)
    actionsWrap.addView(snoozeBtn)
    root.addView(actionsWrap)

    return root
  }

  private fun sendActionBroadcast(actionName: String) {
    val broadcast = Intent(this, PrayerAlarmReceiver::class.java).apply {
      action = actionName
      putExtra(PrayerAlarmReceiver.EXTRA_ALARM_ID, alarmId)
      putExtra(PrayerAlarmReceiver.EXTRA_ALARM_TITLE, alarmTitle)
    }
    sendBroadcast(broadcast)
  }

  private fun registerCloseReceiver() {
    val filter = IntentFilter(PrayerAlarmReceiver.ACTION_CLOSE_UI)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      registerReceiver(closeReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
    } else {
      @Suppress("DEPRECATION")
      registerReceiver(closeReceiver, filter)
    }
  }

  private fun finishAndRemoveTaskSafely() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
      finishAndRemoveTask()
    } else {
      finish()
    }
  }

  private fun dp(value: Int): Int =
    TypedValue.applyDimension(
      TypedValue.COMPLEX_UNIT_DIP,
      value.toFloat(),
      resources.displayMetrics
    ).toInt()
}
