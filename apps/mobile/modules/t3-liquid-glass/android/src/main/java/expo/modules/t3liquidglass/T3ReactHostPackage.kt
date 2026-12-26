package expo.modules.t3liquidglass

import android.app.Activity
import android.app.ActivityManager
import android.app.Application
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Process
import android.util.Log
import com.facebook.react.internal.featureflags.ReactNativeFeatureFlags
import com.facebook.react.internal.featureflags.ReactNativeNewArchitectureFeatureFlagsDefaults
import expo.modules.core.interfaces.ApplicationLifecycleListener
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactNativeHostHandler
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean

private const val TAG = "T3ReactHost"
private const val FAILURE_FILE = "react-native-failure.txt"
private const val PREFERENCES = "t3-react-host"
private const val RESTARTED_AT = "restartedAt"
private const val EXTRA_PID = "pid"

/** A second failure this soon after a restart crashes instead, so a broken launch cannot loop. */
private const val RESTART_WINDOW_MS = 60_000L

/** Keeps a React Native failure from leaving a blank window that takes no touches. */
class T3ReactHostPackage : Package {
  override fun createApplicationLifecycleListeners(context: Context): List<ApplicationLifecycleListener> =
    listOf(ViewPreallocationOff)

  override fun createReactNativeHostHandlers(context: Context): List<ReactNativeHostHandler> =
    listOf(ReactFailureHandler(context.applicationContext))
}

/**
 * React Native 0.88 creates views ahead of the commit that needs them. When the UI thread is busy, a
 * view that is flattened right after it mounts gets lost, and removing it later throws "Unable to find
 * parentView for tag" (react/react-native#60018). Remove this with React Native 0.89, which fixes it.
 *
 * Runs right after MainApplication's `loadReactNative`, before any React instance exists. The
 * defaults here are the ones React Native's stable release level uses.
 */
private object ViewPreallocationOff : ApplicationLifecycleListener {
  override fun onCreate(application: Application) {
    ReactNativeFeatureFlags.dangerouslyForceOverride(
      object : ReactNativeNewArchitectureFeatureFlagsDefaults() {
        override fun disableViewPreallocationAndroid(): Boolean = true
      },
    )
  }
}

/**
 * React Native destroys its instance after an unhandled exception and expects the host to crash. Expo
 * only passes the exception to handlers like this one, so without it the process lives on with an
 * empty window. This writes the exception down and reopens the app.
 */
private class ReactFailureHandler(private val context: Context) : ReactNativeHostHandler {
  private val handled = AtomicBoolean(false)

  override fun onReactInstanceException(useDeveloperSupport: Boolean, exception: Exception) {
    // Development builds show the red box. Tearing down can raise more exceptions after the first.
    if (useDeveloperSupport || !handled.compareAndSet(false, true)) return
    Log.e(TAG, "React Native failed", exception)
    val now = System.currentTimeMillis()
    runCatching {
      File(context.filesDir, FAILURE_FILE).writeText("$now\n${Log.getStackTraceString(exception)}")
    }
    val preferences = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
    val sinceRestart = now - preferences.getLong(RESTARTED_AT, 0)
    // In the background nothing may open an activity; the next launch starts fresh.
    if (!isForeground() || sinceRestart in 0 until RESTART_WINDOW_MS) throw exception
    // Written before the process goes away.
    preferences.edit().putLong(RESTARTED_AT, now).commit()
    context.startActivity(
      Intent(context, T3RestartActivity::class.java)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
        .putExtra(EXTRA_PID, Process.myPid()),
    )
  }

  private fun isForeground(): Boolean {
    val state = ActivityManager.RunningAppProcessInfo()
    ActivityManager.getMyMemoryState(state)
    return state.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
  }
}

/** Runs in its own process: ends the failed one, then opens the app again. */
class T3RestartActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val failed = intent.getIntExtra(EXTRA_PID, -1)
    if (failed > 0) Process.killProcess(failed)
    packageManager.getLaunchIntentForPackage(packageName)?.let {
      startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
    }
    finish()
    Runtime.getRuntime().exit(0)
  }
}
