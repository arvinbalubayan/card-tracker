package expo.modules.shareintake

import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Card Tracker's share target (Phase 2, AC1). Receives plain text shared to the app
 * (ACTION_SEND, text/plain) and holds it in memory until JavaScript takes it.
 *
 * Privacy:
 * - The text is never logged, written to disk or sent anywhere. This module makes no network
 *   calls and declares no permissions.
 * - JavaScript can ask whether a share is waiting without reading it (the lock screen does),
 *   and can discard it unread (a share during first-time setup).
 * - Taking the text clears it here and strips it from the activity's intent, so it is read
 *   once. An intent replayed from recents (FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) is ignored.
 * - A text longer than MAX_CHARS is kept only as a "too long" marker: it never crosses into JS.
 *
 * Threads: the Functions run on the JS thread and OnNewIntent on the main thread, so the state
 * is guarded by `lock`, and the activity's Intent is only changed on the main thread.
 */
class ShareIntakeModule : Module() {
  private class Share(val text: String, val subject: String?, val tooLong: Boolean)

  private val lock = Any()
  private val mainHandler = Handler(Looper.getMainLooper())

  // Guarded by `lock`.
  private var pending: Share? = null
  private var launchIntentChecked = false

  override fun definition() = ModuleDefinition {
    Name("ShareIntake")

    Events("onShareReceived")

    Function("hasPendingShare") {
      checkLaunchIntent()
      synchronized(lock) { pending != null }
    }

    Function("takeSharedText") {
      checkLaunchIntent()
      val share = synchronized(lock) {
        val current = pending
        pending = null
        current
      }
      if (share == null) {
        null
      } else {
        mapOf("text" to share.text, "subject" to share.subject, "tooLong" to share.tooLong)
      }
    }

    Function("discardPendingShare") {
      checkLaunchIntent()
      synchronized(lock) {
        val had = pending != null
        pending = null
        had
      }
    }

    OnNewIntent { intent ->
      // Main thread. A newer share replaces one still waiting.
      if (receive(intent)) sendEvent("onShareReceived", emptyMap<String, Any>())
    }

    OnDestroy {
      synchronized(lock) { pending = null }
    }
  }

  /** The intent that started the activity, read once (a cold start from the share sheet). */
  private fun checkLaunchIntent() {
    val intent = synchronized(lock) {
      if (launchIntentChecked) return
      val current = appContext.currentActivity?.intent ?: return
      launchIntentChecked = true
      current
    }
    receive(intent)
  }

  private fun receive(intent: Intent): Boolean {
    val received = synchronized(lock) {
      val share = try {
        readShare(intent)
      } catch (e: RuntimeException) {
        // A malformed or hostile extras Bundle (BadParcelableException and the like) must not
        // crash the app: it counts as nothing waiting. Nothing about it is logged.
        null
      }
      if (share != null) pending = share
      share != null
    }
    if (received || intent.action == Intent.ACTION_SEND) strip(intent)
    return received
  }

  /** The share in a SEND intent, or null when the intent is not a text share. May throw on a bad Bundle. */
  private fun readShare(intent: Intent): Share? {
    if (intent.action != Intent.ACTION_SEND) return null
    if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return null
    val type = intent.type ?: return null
    if (!type.startsWith("text/plain")) return null
    val text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)
    val subject = intent.getCharSequenceExtra(Intent.EXTRA_SUBJECT)
    // This length check is deliberately stricter than the one in JS (checkReceiptText): it counts
    // the raw text plus the subject, before JS joins them and collapses white space. So a text
    // near the limit can be refused here that JS would have accepted after tidying, but never
    // the other way round: it fails closed, and an over-long text never crosses into JS.
    val length = (text?.length ?: 0) + (subject?.length ?: 0)
    // An empty share still counts, so the app can say "There's no text to read".
    return if (length > MAX_CHARS) Share("", null, true) else Share(text?.toString() ?: "", subject?.toString(), false)
  }

  /**
   * Read once: drop the text from the intent so nothing can read it again. The extras are
   * replaced with an empty Bundle rather than removed one by one, because removing reads the
   * old Bundle, which may be the bad one. The Intent belongs to the activity, so it is only
   * changed on the main thread.
   */
  private fun strip(intent: Intent) {
    val strip = Runnable {
      try {
        intent.replaceExtras(Bundle())
      } catch (e: RuntimeException) {
        // Nothing more to do: the action below still stops it being read as a share again.
      }
      intent.action = Intent.ACTION_MAIN
    }
    if (Looper.myLooper() == Looper.getMainLooper()) strip.run() else mainHandler.post(strip)
  }

  companion object {
    /** The longest text the app reads (RECEIPT_TEXT_MAX in src/api/parsing/text.ts). */
    const val MAX_CHARS = 20_000
  }
}
