package expo.modules.notificationintake

/**
 * When the phone last started, in wall-clock epoch milliseconds (Insights B2: a reminder due
 * before it was missed while the phone was off). Elapsed realtime includes deep sleep, unlike
 * uptime. Pure, so it is JVM-tested; the module passes the two clocks in.
 */
object BootClock {
  fun bootTimeMs(wallClockMs: Long, elapsedRealtimeMs: Long): Long = wallClockMs - elapsedRealtimeMs
}
