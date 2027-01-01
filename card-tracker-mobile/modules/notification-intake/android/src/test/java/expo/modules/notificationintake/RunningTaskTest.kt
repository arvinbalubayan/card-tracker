package expo.modules.notificationintake

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Security review AC20: a task whose finish never comes can't block the texts after it. */
class RunningTaskTest {
  @Test
  fun aFinishedTaskIsCleared() {
    val task = RunningTask()
    assertFalse(task.running)
    val token = task.begin(7)
    assertEquals(7, task.taskId)
    assertFalse("another task's finish", task.finish(8))
    assertTrue(task.finish(7))
    assertNull(task.taskId)
    assertFalse("the watchdog after a normal finish does nothing", task.expire(token))
  }

  @Test
  fun theWatchdogClearsATaskThatNeverFinished() {
    val task = RunningTask()
    val token = task.begin(1)
    // The React context was destroyed: no finish comes.
    assertTrue(task.expire(token))
    assertFalse(task.running)
  }

  @Test
  fun anOlderWatchdogCantClearANewerTaskWithTheSameId() {
    val task = RunningTask()
    val first = task.begin(1)
    assertTrue(task.finish(1))
    // A new context numbers its tasks from 1 again.
    val second = task.begin(1)
    assertFalse(task.expire(first))
    assertTrue(task.running)
    assertTrue(task.expire(second))
  }

  @Test
  fun clearForgetsTheTask() {
    val task = RunningTask()
    val token = task.begin(3)
    task.clear()
    assertFalse(task.running)
    assertFalse(task.expire(token))
    assertFalse(task.finish(3))
  }
}
