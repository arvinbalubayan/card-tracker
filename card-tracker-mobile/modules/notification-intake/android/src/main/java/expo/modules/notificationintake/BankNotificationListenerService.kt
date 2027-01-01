package expo.modules.notificationintake

import android.app.Notification
import android.app.Person
import android.content.ComponentName
import android.os.Build
import android.os.Bundle
import android.os.Parcelable
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * Card Tracker's notification listener (Bank SMS). Android binds it only after the user turns
 * on Card Tracker in Notification access. Only texts from after it connected are read
 * (`readFrom`, review B2; a 60 s grace on a reconnect, review N3): a Messages notification posted now can carry older messages, and
 * those are skipped. JS also drops texts from before the user agreed in the app.
 *
 * Privacy (AC4, AC8):
 * - The posting app is checked first (IntakeFilter.classifyPackage). Any other app's
 *   notification is ignored before its extras are touched.
 * - For Messages apps, the sender is checked next; the text is read only for a bank sender ID.
 * - Ongoing notifications and group summaries are skipped (a summary repeats its messages).
 * - Every read of the Notification and its extras Bundle is inside try/catch: a malformed or
 *   hostile Bundle drops the notification, it never crashes the app.
 * - Matching texts, bounded to IntakeFilter.MAX_TEXT_CHARS, are handed to JS in memory
 *   (HeadlessDispatcher). Nothing is logged, written to disk, or sent anywhere.
 * - Whether to record at all (Card Tracker's own consent flag, set up and unlocked storage) is
 *   decided in JS (src/features/smsAccess/smsIntake.ts).
 *
 * Callbacks arrive on the main thread.
 */
class BankNotificationListenerService : NotificationListenerService() {
  /**
   * The earliest message time read (epoch ms); 0 while not connected, and nothing is read. See
   * IntakeFilter.notBefore: strict on the first connection, a short grace on a reconnect.
   */
  @Volatile private var readFrom = 0L

  override fun onListenerConnected() {
    super.onListenerConnected()
    val isReconnect = connectionsInProcess > 0
    connectionsInProcess += 1
    readFrom = IntakeFilter.notBefore(System.currentTimeMillis(), isReconnect)
  }

  /** Android can unbind the listener (for example after an update); ask to be bound again (review S2). */
  override fun onListenerDisconnected() {
    super.onListenerDisconnected()
    readFrom = 0L
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) requestRebind(ComponentName(this, javaClass))
    } catch (e: Exception) {
      // Android rebinds on its own at the next start, or when access is turned on again.
    }
  }

  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    try {
      val payloads = read(sbn ?: return)
      if (payloads.isNotEmpty()) HeadlessDispatcher.dispatch(applicationContext, payloads)
    } catch (e: Exception) {
      // Dropped. Nothing about it is logged.
    }
  }

  private fun read(sbn: StatusBarNotification): List<IntakeFilter.Payload> {
    val notBefore = readFrom
    if (notBefore <= 0L) return emptyList()
    val filter = BankSources.filter(applicationContext) ?: return emptyList()
    // 1. The app, before anything else about the notification is read.
    val source = filter.classifyPackage(sbn.packageName)
    if (source is IntakeFilter.Source.Ignored) return emptyList()
    if (sbn.isOngoing) return emptyList()
    val notification = sbn.notification ?: return emptyList()
    if (notification.flags and Notification.FLAG_GROUP_SUMMARY != 0) return emptyList()
    val extras = notification.extras ?: return emptyList()
    val postedAt = sbn.postTime
    return when (source) {
      is IntakeFilter.Source.Messaging -> readMessaging(filter, extras, postedAt, notBefore)
      is IntakeFilter.Source.BankApp -> listOfNotNull(
        filter.bankAppPayload(
          source.bankId,
          extras.getCharSequence(Notification.EXTRA_TITLE),
          extras.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: extras.getCharSequence(Notification.EXTRA_TEXT),
          postedAt,
          notBefore,
        ),
      )
      IntakeFilter.Source.Ignored -> emptyList()
    }
  }

  /** 2. The sender, then 3. the text only when the sender is a bank. */
  private fun readMessaging(filter: IntakeFilter, extras: Bundle, postedAt: Long, notBefore: Long): List<IntakeFilter.Payload> {
    val title = extras.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE)
      ?: extras.getCharSequence(Notification.EXTRA_TITLE)
    val messages = messageRefs(extras)
    return filter.selectMessages(
      title,
      messages,
      { extras.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: extras.getCharSequence(Notification.EXTRA_TEXT) },
      postedAt,
      notBefore,
    )
  }

  /** The MessagingStyle messages, newest last. The text of each is read lazily, after the sender check. */
  private fun messageRefs(extras: Bundle): List<IntakeFilter.MessageRef> {
    @Suppress("DEPRECATION")
    val raw: Array<Parcelable>? = extras.getParcelableArray(Notification.EXTRA_MESSAGES)
    if (raw.isNullOrEmpty()) return emptyList()
    // Only the newest few are looked at, however many the Bundle holds.
    val newest = raw.takeLast(IntakeFilter.MAX_MESSAGES * 2)
    return newest.mapNotNull { item ->
      val bundle = item as? Bundle ?: return@mapNotNull null
      IntakeFilter.MessageRef(sender(bundle), bundle.getLong("time", 0L)) { bundle.getCharSequence("text") }
    }
  }

  /** The message's sender name: the "sender" text, or the name of its "sender_person". */
  private fun sender(message: Bundle): CharSequence? {
    message.getCharSequence("sender")?.let { return it }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      @Suppress("DEPRECATION")
      val person = message.getParcelable<Person>("sender_person")
      return person?.name
    }
    return null
  }

  companion object {
    /** Connections since this process started; the first one is the strict one (review N3). */
    @Volatile private var connectionsInProcess = 0
  }
}
