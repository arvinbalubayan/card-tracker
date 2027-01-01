package expo.modules.notificationintake

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BootStampTest {
  @Test
  fun recordsOnlyBootCompleted() {
    assertTrue(BootStamp.shouldRecord("android.intent.action.BOOT_COMPLETED"))
    assertFalse(BootStamp.shouldRecord("android.intent.action.LOCKED_BOOT_COMPLETED"))
    assertFalse(BootStamp.shouldRecord("android.intent.action.MY_PACKAGE_REPLACED"))
    assertFalse(BootStamp.shouldRecord(null))
  }

  @Test
  fun missingValueIsNull() {
    assertNull(BootStamp.readable(0L))
    assertNull(BootStamp.readable(-1L))
    assertEquals(1_800_000_000_000L, BootStamp.readable(1_800_000_000_000L))
  }
}
