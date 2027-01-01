package expo.modules.notificationintake

/**
 * The headless task running now, if any (security review AC20). Each start gets a new token, so
 * the watchdog of an older task can't clear a newer one. Task ids come from the React context and
 * can repeat in a new context, so the token, not the id, says which start a watchdog belongs to.
 * Pure Kotlin, used on the main thread only, and tested on the JVM.
 */
class RunningTask {
  private var counter = 0L
  private var token: Long? = null

  /** The id of the running task, or null when none is running. */
  var taskId: Int? = null
    private set

  val running: Boolean get() = taskId != null

  /** Records the task just started and returns the token its watchdog reports with. */
  fun begin(id: Int): Long {
    counter += 1
    token = counter
    taskId = id
    return counter
  }

  /** The task with `id` finished. True when it was the running one. */
  fun finish(id: Int): Boolean {
    if (taskId != id) return false
    clear()
    return true
  }

  /**
   * The watchdog of start `token` fired. True (and the task is cleared) when that start is still
   * the running one: its finish never came, for example because the React context was destroyed.
   */
  fun expire(token: Long): Boolean {
    if (this.token != token || taskId == null) return false
    clear()
    return true
  }

  fun clear() {
    token = null
    taskId = null
  }
}
