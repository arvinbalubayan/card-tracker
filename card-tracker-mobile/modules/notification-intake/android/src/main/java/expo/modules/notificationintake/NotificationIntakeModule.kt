package expo.modules.notificationintake

import android.app.NotificationManager
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The app's side of Bank SMS: whether Android's notification access is on for Card Tracker's
 * listener, and the settings pages to turn it on or off. No text passes through here; the
 * listener hands texts to JS through HeadlessDispatcher. No permissions are requested here,
 * and nothing is logged. It also reports when the phone last started (reminder catch-up).
 */
class NotificationIntakeModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw IllegalStateException("No context")

  override fun definition() = ModuleDefinition {
    Name("NotificationIntake")

    Function("isAccessGranted") {
      try {
        isAccessGranted(context)
      } catch (e: Exception) {
        false
      }
    }

    /** When the phone last started (epoch ms), for reminder catch-up after a restart. */
    Function("bootTimeMs") {
      BootClock.bootTimeMs(System.currentTimeMillis(), SystemClock.elapsedRealtime()).toDouble()
    }

    /** When BOOT_COMPLETED last arrived (epoch ms, AlarmsRestoredReceiver), or null. */
    Function("alarmsRestoredAtMs") {
      try {
        val prefs = context.getSharedPreferences(BootStamp.PREFS, Context.MODE_PRIVATE)
        BootStamp.readable(prefs.getLong(BootStamp.KEY, 0L))?.toDouble()
      } catch (e: Exception) {
        null
      }
    }

    /** "access" (Card Tracker's notification access switch), "appInfo", "appNotifications". */
    Function("openSettings") { page: String ->
      try {
        openSettings(page)
      } catch (e: Exception) {
        false
      }
    }
  }

  private fun listener(context: Context) = ComponentName(context, BankNotificationListenerService::class.java)

  private fun isAccessGranted(context: Context): Boolean {
    val component = listener(context)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      val manager = context.getSystemService(NotificationManager::class.java) ?: return false
      return manager.isNotificationListenerAccessGranted(component)
    }
    val flat = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners") ?: return false
    return flat.split(':').any { ComponentName.unflattenFromString(it) == component }
  }

  private fun openSettings(page: String): Boolean {
    val ctx = context
    val pkg = ctx.packageName
    val intents: List<Intent> = when (page) {
      "access" -> buildList {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
          add(
            Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
              .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, listener(ctx).flattenToString()),
          )
        }
        add(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
      }
      "appInfo" -> listOf(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", pkg, null)))
      "appNotifications" -> listOf(
        Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, pkg),
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", pkg, null)),
      )
      else -> emptyList()
    }
    val activity = appContext.currentActivity
    for (intent in intents) {
      try {
        if (activity != null) {
          activity.startActivity(intent)
        } else {
          ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
        return true
      } catch (e: ActivityNotFoundException) {
        // Try the next page.
      } catch (e: SecurityException) {
        // Try the next page.
      }
    }
    return false
  }
}
