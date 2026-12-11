package expo.modules.t3liquidglass

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import androidx.core.content.ContextCompat
import com.facebook.react.modules.network.OkHttpClientProvider
import com.facebook.react.modules.websocket.WebSocketModule
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Configures React Native's Android OkHttp WebSocket stack for faster handshakes and native
 * protocol-level 15s keep-alive pings (which continue even while Android pauses JS timers),
 * provides connection-pool eviction on network/resume transitions, and manages the optional
 * low-priority [T3KeepAliveService].
 */
class T3KeepAliveModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("T3KeepAlive")

    OnCreate {
      configureWebSocketClientOnce()
    }

    Function("startKeepAlive") {
      val context = appContext.reactContext ?: return@Function false
      val intent = Intent(context, T3KeepAliveService::class.java).apply {
        action = T3KeepAliveService.ACTION_START
      }
      runCatching {
        ContextCompat.startForegroundService(context, intent)
        true
      }.getOrDefault(false)
    }

    // What the notification says, how many agents are working, and whether the app is in the
    // background, which together decide when the service lets go.
    Function("setKeepAliveState") { title: String, text: String, activeCount: Int, background: Boolean ->
      T3KeepAliveService.state = T3KeepAliveService.State(title, text, activeCount, background)
      Handler(Looper.getMainLooper()).post { T3KeepAliveService.instance?.refresh() }
    }

    Function("stopKeepAlive") {
      val context = appContext.reactContext ?: return@Function false
      runCatching {
        context.stopService(Intent(context, T3KeepAliveService::class.java))
        true
      }.getOrDefault(false)
    }

    Function("evictConnectionPool") {
      Thread {
        runCatching {
          OkHttpClientProvider.getOkHttpClient().connectionPool.evictAll()
        }
      }.apply {
        name = "T3KeepAlive-evictPool"
        isDaemon = true
      }.start()
    }

    Function("isIgnoringBatteryOptimizations") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return@Function true
      val context = appContext.reactContext ?: return@Function false
      val pm = context.getSystemService(PowerManager::class.java) ?: return@Function false
      pm.isIgnoringBatteryOptimizations(context.packageName)
    }

    Function("requestIgnoreBatteryOptimizations") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return@Function true
      val context = appContext.reactContext ?: return@Function false
      val activity = appContext.currentActivity
      val direct = Intent(
        Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
        Uri.parse("package:${context.packageName}"),
      )
      val fallback = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
      runCatching {
        if (activity != null) {
          activity.runOnUiThread {
            runCatching { activity.startActivity(direct) }
              .onFailure { runCatching { activity.startActivity(fallback) } }
          }
        } else {
          runCatching { context.startActivity(direct.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
            .onFailure {
              runCatching { context.startActivity(fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
            }
        }
        true
      }.getOrDefault(false)
    }
  }

  private companion object {
    private val wsConfigured = AtomicBoolean(false)

    private fun configureWebSocketClientOnce() {
      if (!wsConfigured.compareAndSet(false, true)) return
      runCatching {
        WebSocketModule.setCustomClientBuilder { builder ->
          builder
            .pingInterval(15, TimeUnit.SECONDS)
            .connectTimeout(8, TimeUnit.SECONDS)
            .writeTimeout(15, TimeUnit.SECONDS)
            .readTimeout(0, TimeUnit.SECONDS)
            .retryOnConnectionFailure(true)
        }
      }
    }
  }
}
