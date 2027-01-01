package expo.modules.notificationintake

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Records when the phone finished starting (Insights R2): BOOT_COMPLETED is also when
 * expo-notifications re-registers the scheduled reminders, so a reminder due before this moment
 * (and never delivered) was missed and is caught up. Non-exported; only BOOT_COMPLETED (never
 * LOCKED_BOOT_COMPLETED, so it doesn't run before the first unlock). It stores one timestamp in
 * app-private SharedPreferences, which the backup and data-extraction rules exclude, and
 * nothing else. Nothing is logged.
 */
class AlarmsRestoredReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    if (!BootStamp.shouldRecord(intent?.action)) return
    try {
      context.getSharedPreferences(BootStamp.PREFS, Context.MODE_PRIVATE)
        .edit()
        .putLong(BootStamp.KEY, System.currentTimeMillis())
        .apply()
    } catch (e: Exception) {
      // Nothing to do: the app falls back to the boot time.
    }
  }
}

/** The receiver's rules, pure so they are JVM-tested. */
object BootStamp {
  const val PREFS = "card_tracker_boot"
  const val KEY = "alarmsRestoredAtMs"

  fun shouldRecord(action: String?): Boolean = action == Intent.ACTION_BOOT_COMPLETED

  /** A stored value that is a real time, or null. */
  fun readable(value: Long): Long? = if (value > 0L) value else null
}
