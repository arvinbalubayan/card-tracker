package expo.modules.notificationintake

import org.junit.Assert.assertEquals
import org.junit.Test

class BootClockTest {
  @Test
  fun bootTimeIsTheWallClockLessTheTimeSinceBoot() {
    assertEquals(1_000L, BootClock.bootTimeMs(wallClockMs = 61_000L, elapsedRealtimeMs = 60_000L))
  }

  @Test
  fun includesTimeSpentAsleep() {
    // Three days since boot, most of it in deep sleep: elapsed realtime still counts it.
    val threeDays = 3L * 24 * 60 * 60 * 1000
    assertEquals(1_800_000_000_000L - threeDays, BootClock.bootTimeMs(1_800_000_000_000L, threeDays))
  }
}
