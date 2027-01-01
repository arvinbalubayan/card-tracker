package expo.modules.notificationintake

import android.content.Context
import org.json.JSONObject

/**
 * Builds the IntakeFilter from config/notification_intake/bank-sources.json, packaged as an APK
 * asset (see build.gradle). The same file is the app's list (src/constants/bankSenders.ts).
 * Read once and kept in memory. If it can't be read, nothing is read at all (fails closed).
 */
object BankSources {
  const val ASSET = "notification_intake/bank-sources.json"

  @Volatile private var cached: IntakeFilter? = null
  @Volatile private var failed = false

  fun filter(context: Context): IntakeFilter? {
    cached?.let { return it }
    if (failed) return null
    return try {
      val json = context.assets.open(ASSET).bufferedReader(Charsets.UTF_8).use { it.readText() }
      parse(json).also { cached = it }
    } catch (e: Exception) {
      // A missing or broken list: read nothing. Not logged.
      failed = true
      null
    }
  }

  /** Parses the config. Throws on a malformed file, so the caller fails closed. */
  fun parse(json: String): IntakeFilter {
    val root = JSONObject(json)
    val messaging = ArrayList<String>()
    val apps = root.getJSONArray("messagingApps")
    for (i in 0 until apps.length()) messaging.add(apps.getJSONObject(i).getString("package"))

    val bankApps = HashMap<String, String>()
    val senders = HashMap<String, String>()
    val banks = root.getJSONArray("banks")
    for (i in 0 until banks.length()) {
      val bank = banks.getJSONObject(i)
      val id = bank.getString("id")
      val packages = bank.getJSONArray("appPackages")
      for (j in 0 until packages.length()) bankApps[packages.getJSONObject(j).getString("package")] = id
      val ids = bank.getJSONArray("smsSenders")
      for (j in 0 until ids.length()) senders[ids.getJSONObject(j).getString("sender")] = id
    }
    return IntakeFilter(messaging, bankApps, senders)
  }
}
