package expo.modules.notificationintake

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Review N2: a stale start attempt can't end a newer one. */
class StartAttemptsTest {
  @Test
  fun endsOnlyTheCurrentAttempt() {
    val attempts = StartAttempts()
    assertFalse(attempts.starting)
    val first = attempts.begin()
    assertTrue(attempts.starting)
    assertTrue(attempts.end(first))
    assertFalse(attempts.starting)
  }

  @Test
  fun ignoresALateFailureFromAnOlderAttempt() {
    val attempts = StartAttempts()
    val first = attempts.begin()
    // The first attempt timed out...
    assertTrue(attempts.end(first))
    // ...a new one started, then the first one's watcher thread reports a failure.
    val second = attempts.begin()
    assertFalse(attempts.end(first))
    assertTrue("the newer attempt was ended", attempts.starting)
    assertTrue(attempts.end(second))
  }

  @Test
  fun aTimeoutAfterASuccessfulStartDoesNothing() {
    val attempts = StartAttempts()
    val token = attempts.begin()
    attempts.endAny() // The React context came up.
    assertFalse(attempts.end(token))
    val next = attempts.begin()
    assertFalse(attempts.end(token))
    assertTrue(attempts.starting)
    assertTrue(attempts.end(next))
  }
}
