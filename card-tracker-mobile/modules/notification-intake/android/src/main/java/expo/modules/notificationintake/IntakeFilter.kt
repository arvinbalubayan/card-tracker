package expo.modules.notificationintake

/**
 * Which notifications Card Tracker reads (Bank SMS, AC4). Pure Kotlin with no Android types, so
 * the JVM unit tests run it directly. The lists come from config/notification_intake/bank-sources.json
 * (BankSources.kt). This is the only copy of the logic: JS never decides what is read.
 *
 * Order of checks, cheapest and least revealing first:
 * 1. The posting app's package. Anything not on the list is ignored before the notification is
 *    looked at at all.
 * 2. Messaging apps only: the sender (or conversation title). Only a bank sender ID lets the text
 *    be read.
 * 3. Only then the text, bounded to MAX_TEXT_CHARS.
 *
 * Texts from before the listener connected (`notBefore`) are skipped too (review B2): a Messages
 * notification carries the conversation's recent history, which was never agreed to.
 */
class IntakeFilter(
  messagingPackages: Collection<String>,
  /** Bank app package to bank id. */
  bankAppPackages: Map<String, String>,
  /** Bank SMS sender ID (as written in the config) to bank id. */
  smsSenders: Map<String, String>,
) {
  sealed class Source {
    object Ignored : Source()
    object Messaging : Source()
    data class BankApp(val bankId: String) : Source()
  }

  /** One message in a messaging notification. `text` is only called when the sender matched. */
  class MessageRef(val sender: CharSequence?, val postedAt: Long, val text: () -> CharSequence?)

  /** `origin` is ORIGIN_MESSAGING or ORIGIN_BANK_APP (review S4). */
  data class Payload(val bankId: String, val text: String, val postedAt: Long, val origin: String)

  private val messaging: Set<String> = messagingPackages.toSet()
  private val bankApps: Map<String, String> = bankAppPackages.toMap()
  private val senders: Map<String, String> =
    smsSenders.mapNotNull { (sender, bankId) -> normaliseSender(sender)?.let { it to bankId } }.toMap()

  fun classifyPackage(packageName: String?): Source {
    if (packageName == null) return Source.Ignored
    if (packageName in messaging) return Source.Messaging
    val bankId = bankApps[packageName] ?: return Source.Ignored
    return Source.BankApp(bankId)
  }

  /** The bank whose SMS sender ID this is, or null. Exact match after normalising, never a substring. */
  fun bankForSender(sender: CharSequence?): String? {
    val key = normaliseSender(sender) ?: return null
    return senders[key]
  }

  /**
   * The bank texts in a messaging notification. With a MessagingStyle message list, each message
   * is read only when its own sender is a bank (a message with no sender is the user's own reply
   * and is skipped), and the notification's own text is never used (review S9: it can be the
   * user's reply). Only without a message list is the single text read, and only when the title
   * is a bank. At most MAX_MESSAGES of the newest messages are looked at. A message from before
   * `notBefore` is skipped: its time is its own, or the notification's when it has none.
   */
  fun selectMessages(
    title: CharSequence?,
    messages: List<MessageRef>,
    fallbackText: () -> CharSequence?,
    postedAt: Long,
    notBefore: Long,
  ): List<Payload> {
    val out = ArrayList<Payload>()
    if (messages.isNotEmpty()) {
      for (message in messages.filter { it.sender != null }.takeLast(MAX_MESSAGES)) {
        val bankId = bankForSender(message.sender) ?: continue
        val time = message.postedAt.takeIf { it > 0 } ?: postedAt
        if (time < notBefore) continue
        bounded(message.text())?.let { out.add(Payload(bankId, it, time, ORIGIN_MESSAGING)) }
      }
      return out
    }
    if (postedAt < notBefore) return out
    val bankId = bankForSender(title) ?: return out
    bounded(fallbackText())?.let { out.add(Payload(bankId, it, postedAt, ORIGIN_MESSAGING)) }
    return out
  }

  /** A bank app's notification: its title and text together, so the rules see both. */
  fun bankAppPayload(bankId: String, title: CharSequence?, text: CharSequence?, postedAt: Long, notBefore: Long): Payload? {
    if (postedAt < notBefore) return null
    if (text == null || text.isBlank()) return null
    if ((title?.length ?: 0) + text.length > MAX_TEXT_CHARS) return null
    val joined = if (title.isNullOrEmpty()) text.toString() else "$title\n$text"
    return bounded(joined)?.let { Payload(bankId, it, postedAt, ORIGIN_BANK_APP) }
  }

  companion object {
    /**
     * The longest bank text passed on. Real charge alerts are a few hundred characters; a longer
     * one is dropped whole (never cut), so nothing long or odd crosses into JS.
     */
    const val MAX_TEXT_CHARS = 4_000

    /**
     * How far back a reconnect reads (review N3). Android can unbind and rebind the listener
     * (an app update, memory pressure); a text stamped just before the rebind would otherwise be
     * skipped. Repeats are caught by the fingerprint in JS.
     */
    const val RECONNECT_GRACE_MS = 60_000L

    /**
     * The earliest message time read after a connection at `connectedAt`. The first connection
     * (access just turned on, in this process) is strict: nothing from before it, so the
     * conversation history isn't read. A later reconnect reads RECONNECT_GRACE_MS further back.
     * JS still drops anything from before the in-app consent.
     */
    fun notBefore(connectedAt: Long, isReconnect: Boolean): Long =
      if (isReconnect) maxOf(1L, connectedAt - RECONNECT_GRACE_MS) else connectedAt

    const val ORIGIN_MESSAGING = "messaging"
    const val ORIGIN_BANK_APP = "bank-app"

    /** Newest messages looked at in one messaging notification. */
    const val MAX_MESSAGES = 5

    /** Longest sender or title compared; anything longer can't be a bank sender ID. */
    const val MAX_SENDER_CHARS = 40

    /** "Sec Bank", "SECBANK" and "sec-bank" all give "SECBANK". Null when empty or too long. */
    fun normaliseSender(sender: CharSequence?): String? {
      if (sender == null || sender.length > MAX_SENDER_CHARS) return null
      val out = StringBuilder(sender.length)
      for (c in sender) {
        if (c in 'a'..'z') out.append(c - 32) else if (c in 'A'..'Z' || c in '0'..'9') out.append(c)
      }
      return if (out.isEmpty()) null else out.toString()
    }

    fun bounded(text: CharSequence?): String? {
      if (text == null || text.isEmpty() || text.length > MAX_TEXT_CHARS) return null
      val s = text.toString()
      return if (s.isBlank()) null else s
    }
  }
}
