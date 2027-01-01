package expo.modules.notificationintake

import android.content.Context
import android.os.Handler
import android.os.Looper
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactInstanceEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import com.facebook.react.jstasks.HeadlessJsTaskEventListener
import java.util.concurrent.TimeUnit

/**
 * Hands bank texts to the JS rules as headless JS tasks (AC9), in this process and in memory:
 * no Intent, no file, no queue on disk. The app's JS registers the task in index.ts
 * (src/features/smsAccess/bankNotificationTask.ts); it parses and saves through the same
 * receipt service as a share, so the rules aren't copied into Kotlin.
 *
 * - If JS isn't running (the app was closed), the React host is started without an activity and
 *   the texts wait in memory, at most MAX_WAITING of them, until it's ready. If it isn't ready
 *   within START_TIMEOUT_MS, or the start fails, the waiting texts are dropped (review S1).
 *   Each start attempt has a token (StartAttempts): a late failure or timeout from an older
 *   attempt is ignored, so it can't drop a newer attempt's texts (review N2).
 * - Tasks are started one at a time: the next starts when the one before finishes or reaches
 *   TASK_TIMEOUT_MS (review S3). That limit covers the JS side's own limit per text (10 s) and
 *   the short wait for a text that ran out of time (5 s); Android's timeout only marks the task
 *   finished, the JS side stops itself.
 * - If the React context is destroyed while a task runs, its finish never comes. A watchdog per
 *   task (WATCHDOG_MS) then clears it, so the texts after it aren't blocked; if the context is
 *   gone, the waiting texts are dropped and the context forgotten, so no text stays in memory
 *   (security review AC20). A context without an active React instance is never used.
 *
 * Main thread only.
 */
object HeadlessDispatcher {
  const val TASK_KEY = "CardTrackerBankNotification"
  const val TASK_TIMEOUT_MS = 16_000L
  const val START_TIMEOUT_MS = 15_000L
  const val MAX_WAITING = 50
  /** Past the task's own timeout, by when its finish must have come. */
  const val WATCHDOG_MS = TASK_TIMEOUT_MS + 4_000L

  private val main = Handler(Looper.getMainLooper())
  private val waiting = ArrayDeque<IntakeFilter.Payload>()
  /** The current host start attempt; a stale attempt's callbacks are ignored (review N2). */
  private val attempts = StartAttempts()
  /** The task running now (security review AC20), and the task context it runs in. */
  private val running = RunningTask()
  private var listenedContext: HeadlessJsTaskContext? = null


  private val taskListener = object : HeadlessJsTaskEventListener {
    override fun onHeadlessJsTaskStart(taskId: Int) = Unit

    override fun onHeadlessJsTaskFinish(taskId: Int) {
      // Called on the main thread; posted anyway so the next task starts after this one is done.
      main.post {
        if (running.finish(taskId)) startNextOrDrop()
      }
    }
  }

  /** The context the next task starts in (refreshed whenever the host gives us one). */
  private var currentContext: ReactContext? = null

  fun dispatch(context: Context, payloads: List<IntakeFilter.Payload>) {
    val app = context.applicationContext
    main.post {
      try {
        for (payload in payloads) {
          if (waiting.size >= MAX_WAITING) break // A burst beyond the limit is dropped, not queued on disk.
          waiting.addLast(payload)
        }
        val host = (app as? ReactApplication)?.reactHost
        if (host == null) {
          // No new-architecture React host: nothing can read the texts, so they're dropped.
          waiting.clear()
          return@post
        }
        val reactContext = host.currentReactContext
        if (reactContext != null && reactContext.hasActiveReactInstance()) {
          ready(reactContext)
        } else {
          // A destroyed context is never used; the host is started again.
          if (reactContext != null) forgetContext()
          start(host)
        }
      } catch (e: Exception) {
        waiting.clear()
      }
    }
  }

  private fun start(host: ReactHost) {
    if (attempts.starting) return
    val token = attempts.begin()
    // Left to run even after a successful start: by then the token is stale and it does nothing.
    main.postDelayed({ failStart(host, null, token) }, START_TIMEOUT_MS)
    val listener = object : ReactInstanceEventListener {
      override fun onReactContextInitialized(context: ReactContext) {
        host.removeReactInstanceEventListener(this)
        main.post { ready(context) }
      }
    }
    host.addReactInstanceEventListener(listener)
    // The context may have come up between the check in dispatch() and adding the listener.
    host.currentReactContext?.takeIf { it.hasActiveReactInstance() }?.let { context ->
      host.removeReactInstanceEventListener(listener)
      ready(context)
      return
    }
    try {
      val task = host.start()
      // start() reports failure asynchronously: wait for it off the main thread.
      Thread {
        try {
          task.waitForCompletion(START_TIMEOUT_MS, TimeUnit.MILLISECONDS)
          if (task.isFaulted() || task.isCancelled()) main.post { failStart(host, listener, token) }
        } catch (e: Exception) {
          main.post { failStart(host, listener, token) }
        }
      }.start()
    } catch (e: Exception) {
      failStart(host, listener, token)
    }
  }

  /**
   * Ends start attempt `token` and drops the waiting texts: the start failed or timed out. Does
   * nothing for an attempt that is no longer the current one.
   */
  private fun failStart(host: ReactHost, listener: ReactInstanceEventListener?, token: Long) {
    if (listener != null) {
      try {
        host.removeReactInstanceEventListener(listener)
      } catch (e: Exception) {
        // Already removed.
      }
    }
    if (!attempts.end(token)) return
    waiting.clear()
  }

  private fun ready(context: ReactContext) {
    attempts.endAny()
    currentContext = context
    try {
      val tasks = HeadlessJsTaskContext.getInstance(context)
      if (listenedContext !== tasks) {
        listenedContext?.removeTaskEventListener(taskListener)
        tasks.addTaskEventListener(taskListener)
        listenedContext = tasks
        // A task of the old context won't report its finish here.
        running.clear()
      }
      startNextOrDrop()
    } catch (e: Exception) {
      waiting.clear()
    }
  }

  /** Forgets the context, its task listener and the running task (the context is gone). */
  private fun forgetContext() {
    try {
      listenedContext?.removeTaskEventListener(taskListener)
    } catch (e: Exception) {
      // The context is already torn down.
    }
    listenedContext = null
    currentContext = null
    running.clear()
  }

  /** The context is gone: forget it and drop the waiting texts. */
  private fun drop() {
    forgetContext()
    waiting.clear()
  }

  /**
   * The watchdog of task start `token` (security review AC20): if that task is still marked as
   * running, its finish never came. Clear it; then go on with the next text, or drop them all
   * when the context is gone.
   */
  private fun onWatchdog(token: Long) {
    if (!running.expire(token)) return
    val context = currentContext
    if (context == null || !context.hasActiveReactInstance()) drop() else startNextOrDrop()
  }

  /** Starts the next waiting text, unless one is running. */
  private fun startNextOrDrop() {
    if (running.running) return
    val context = currentContext ?: return
    val tasks = listenedContext ?: return
    val payload = waiting.removeFirstOrNull() ?: return
    try {
      val data = Arguments.createMap().apply {
        putString("bankId", payload.bankId)
        putString("text", payload.text)
        putDouble("postedAt", payload.postedAt.toDouble())
        putString("origin", payload.origin)
      }
      if (!context.hasActiveReactInstance()) {
        drop()
        return
      }
      val id = tasks.startTask(HeadlessJsTaskConfig(TASK_KEY, data, TASK_TIMEOUT_MS, true))
      val token = running.begin(id)
      // Left to run after a normal finish: by then the token is stale and it does nothing.
      main.postDelayed({ onWatchdog(token) }, WATCHDOG_MS)
    } catch (e: Exception) {
      running.clear()
      waiting.clear()
    }
  }
}
