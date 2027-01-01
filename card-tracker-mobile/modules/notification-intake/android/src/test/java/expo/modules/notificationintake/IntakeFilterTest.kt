package expo.modules.notificationintake

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** AC4: the package and sender filter, on the real bank-sources.json. Made-up texts only. */
class IntakeFilterTest {
  private val filter: IntakeFilter = BankSources.parse(
    File("../config/notification_intake/bank-sources.json").readText(Charsets.UTF_8),
  )

  private val messages = "com.google.android.apps.messaging"

  @Test
  fun ignoresEveryOtherApp() {
    for (pkg in listOf("com.whatsapp", "com.facebook.orca", "com.google.android.gm", "com.globe.gcash.android", "", "com.bpi.ng.app.fake")) {
      assertEquals(pkg, IntakeFilter.Source.Ignored, filter.classifyPackage(pkg))
    }
    assertEquals(IntakeFilter.Source.Ignored, filter.classifyPackage(null))
  }

  @Test
  fun knowsTheMessagingAndBankApps() {
    assertEquals(IntakeFilter.Source.Messaging, filter.classifyPackage(messages))
    assertEquals(IntakeFilter.Source.Messaging, filter.classifyPackage("com.samsung.android.messaging"))
    assertEquals(IntakeFilter.Source.BankApp("bdo"), filter.classifyPackage("ph.com.bdo.retail"))
    assertEquals(IntakeFilter.Source.BankApp("bpi"), filter.classifyPackage("com.bpi.ng.app"))
    assertEquals(IntakeFilter.Source.BankApp("metrobank"), filter.classifyPackage("ph.com.metrobank.mcc.mbonline"))
    assertEquals(IntakeFilter.Source.BankApp("security-bank"), filter.classifyPackage("com.securitybank.bbx"))
    assertEquals(IntakeFilter.Source.BankApp("unionbank"), filter.classifyPackage("com.unionbankph.online"))
  }

  @Test
  fun matchesBankSendersExactlyAfterNormalising() {
    assertEquals("bdo", filter.bankForSender("BDO"))
    assertEquals("bdo", filter.bankForSender("bdo"))
    assertEquals("security-bank", filter.bankForSender("Sec Bank"))
    assertEquals("unionbank", filter.bankForSender("UNION-BANK"))
    assertNull(filter.bankForSender("Mom"))
    assertNull(filter.bankForSender("BDO Friends"))
    assertNull(filter.bankForSender("+639171234567"))
    assertNull(filter.bankForSender(null))
    assertNull(filter.bankForSender("B".repeat(41)))
  }

  @Test
  fun readsNoTextFromAPersonalConversation() {
    var read = false
    val refs = listOf(IntakeFilter.MessageRef("Mom", 1L) { read = true; "See you at 5" })
    assertTrue(filter.selectMessages("Mom", refs, { read = true; "See you at 5" }, 1L, 0L).isEmpty())
    assertFalse("text was read for a non-bank sender", read)
  }

  @Test
  fun readsNoTextWhenTheTitleIsNotABank() {
    var read = false
    assertTrue(filter.selectMessages("Mom", emptyList(), { read = true; "hello" }, 1L, 0L).isEmpty())
    assertFalse(read)
  }

  @Test
  fun readsOnlyTheBankMessagesAndSkipsTheUsersOwnReplies() {
    val refs = listOf(
      IntakeFilter.MessageRef("BDO", 10L) { "BDO: card ending 1234 was used for PHP 10.00 at SAMPLE SHOP." },
      IntakeFilter.MessageRef(null, 11L) { "my own reply" },
      IntakeFilter.MessageRef("Mom", 12L) { "not a bank" },
    )
    val out = filter.selectMessages("BDO", refs, { "fallback" }, 99L, 0L)
    assertEquals(1, out.size)
    assertEquals("bdo", out[0].bankId)
    assertEquals(10L, out[0].postedAt)
  }

  @Test
  fun fallsBackToTheTextWhenThereIsNoMessageList() {
    val out = filter.selectMessages("BPI", emptyList(), { "BPI: purchase of PHP 1.00 at SAMPLE." }, 5L, 0L)
    assertEquals(listOf(IntakeFilter.Payload("bpi", "BPI: purchase of PHP 1.00 at SAMPLE.", 5L, IntakeFilter.ORIGIN_MESSAGING)), out)
  }

  @Test
  fun dropsTextsOverTheLimitWhole() {
    val long = "x".repeat(IntakeFilter.MAX_TEXT_CHARS + 1)
    assertTrue(filter.selectMessages("BDO", emptyList(), { long }, 1L, 0L).isEmpty())
    assertNull(filter.bankAppPayload("bdo", "Alert", long, 1L, 0L))
    assertNull(filter.bankAppPayload("bdo", "Alert", "   ", 1L, 0L))
  }

  @Test
  fun looksAtNoMoreThanTheNewestMessages() {
    val refs = (1..20).map { i -> IntakeFilter.MessageRef("BDO", i.toLong()) { "text $i" } }
    val out = filter.selectMessages("BDO", refs, { null }, 0L, 0L)
    assertEquals(IntakeFilter.MAX_MESSAGES, out.size)
    assertEquals("text 20", out.last().text)
  }

  @Test
  fun joinsABankAppTitleAndText() {
    assertEquals(
      IntakeFilter.Payload("unionbank", "Card alert\nYour card was used.", 3L, IntakeFilter.ORIGIN_BANK_APP),
      filter.bankAppPayload("unionbank", "Card alert", "Your card was used.", 3L, 0L),
    )
  }

  @Test
  fun skipsMessagesFromBeforeTheListenerConnected() {
    var oldRead = false
    val refs = listOf(
      IntakeFilter.MessageRef("BDO", 900L) { oldRead = true; "old charge" },
      IntakeFilter.MessageRef("BDO", 1_100L) { "new charge" },
      // No time of its own: the notification's time (1_200) counts.
      IntakeFilter.MessageRef("BDO", 0L) { "untimed charge" },
    )
    val out = filter.selectMessages("BDO", refs, { "fallback" }, 1_200L, 1_000L)
    assertEquals(listOf("new charge", "untimed charge"), out.map { it.text })
    assertEquals(listOf(1_100L, 1_200L), out.map { it.postedAt })
    assertFalse("an older message was read", oldRead)
    assertTrue(filter.selectMessages("BDO", emptyList(), { "old" }, 999L, 1_000L).isEmpty())
    assertNull(filter.bankAppPayload("bdo", "Alert", "Your card was used.", 999L, 1_000L))
  }

  @Test
  fun neverReadsTheNotificationTextWhenThereIsAMessageList() {
    var read = false
    // Only the user's own replies: no sender. The title is the bank, but the text is the reply.
    val refs = listOf(IntakeFilter.MessageRef(null, 10L) { "my reply" })
    assertTrue(filter.selectMessages("BDO", refs, { read = true; "my reply" }, 10L, 0L).isEmpty())
    assertFalse("the notification text was read", read)
  }

  @Test
  fun tagsWhichKindOfAppPostedIt() {
    val sms = filter.selectMessages("BDO", listOf(IntakeFilter.MessageRef("BDO", 5L) { "BDO text" }), { null }, 5L, 0L)
    assertEquals(IntakeFilter.ORIGIN_MESSAGING, sms.single().origin)
    assertEquals(IntakeFilter.ORIGIN_BANK_APP, filter.bankAppPayload("bdo", null, "BDO alert", 5L, 0L)?.origin)
  }

  @Test
  fun isStrictOnTheFirstConnectionAndGivesAGraceOnAReconnect() {
    assertEquals(100_000L, IntakeFilter.notBefore(100_000L, isReconnect = false))
    assertEquals(40_000L, IntakeFilter.notBefore(100_000L, isReconnect = true))
    // Never 0 or less: 0 means "not connected, read nothing".
    assertEquals(1L, IntakeFilter.notBefore(30_000L, isReconnect = true))
    // A text stamped 30 s before a reconnect is read; one 2 minutes before is not.
    val refs = listOf(
      IntakeFilter.MessageRef("BDO", 70_000L) { "just before the rebind" },
      IntakeFilter.MessageRef("BDO", 20_000L) { "long before" },
    )
    val out = filter.selectMessages("BDO", refs, { null }, 100_000L, IntakeFilter.notBefore(100_000L, isReconnect = true))
    assertEquals(listOf("just before the rebind"), out.map { it.text })
  }
}
