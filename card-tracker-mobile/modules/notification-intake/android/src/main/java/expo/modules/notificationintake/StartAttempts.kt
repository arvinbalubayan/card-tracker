package expo.modules.notificationintake

/**
 * Which React host start attempt is current (review N2). Each attempt gets a new token; the
 * watcher thread and the timeout of an older attempt report with their own token and are
 * ignored, so they can't end a newer attempt or drop its waiting texts. Pure Kotlin, used on
 * the main thread only, and tested on the JVM.
 */
class StartAttempts {
  private var counter = 0L
  private var current: Long? = null

  /** Whether an attempt is under way. */
  val starting: Boolean get() = current != null

  /** Starts a new attempt and returns its token. */
  fun begin(): Long {
    counter += 1
    current = counter
    return counter
  }

  /** Ends the attempt if `token` is the current one. True when it was. */
  fun end(token: Long): Boolean {
    if (current != token) return false
    current = null
    return true
  }

  /** Ends whatever attempt is under way (the React context is ready). */
  fun endAny() {
    current = null
  }
}
