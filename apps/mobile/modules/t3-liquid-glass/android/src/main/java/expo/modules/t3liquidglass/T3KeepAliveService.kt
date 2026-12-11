package expo.modules.t3liquidglass

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat

/**
 * Low-priority foreground service that keeps Android/OEM power managers (such as ColorOS) from
 * freezing the process and tearing down active WebSocket sessions while the app is in background.
 * It does not hold a CPU WakeLock; native OkHttp WebSocket ping frames keep NAT/Tailscale warm.
 *
 * It only holds on while it is worth it: in the background with no agent working it stops after
 * [IDLE_GRACE_MS], and the app starts it again when it returns to the foreground.
 */
class T3KeepAliveService : Service() {
  private val handler = Handler(Looper.getMainLooper())
  private val idleStop = Runnable { stopKeepAlive() }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    instance = this
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      stopKeepAlive()
      return START_NOT_STICKY
    }
    ensureChannel()
    val serviceType =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
      } else {
        0
      }
    runCatching {
      ServiceCompat.startForeground(this, NOTIFICATION_ID, buildNotification(), serviceType)
    }.onFailure {
      stopSelf()
      return START_NOT_STICKY
    }
    refresh()
    return START_NOT_STICKY
  }

  /** Re-reads [state]: reschedules the idle stop and redraws the notification. */
  internal fun refresh() {
    handler.removeCallbacks(idleStop)
    val current = state
    if (current.background && current.activeCount == 0) {
      handler.postDelayed(idleStop, IDLE_GRACE_MS)
    }
    getSystemService(NotificationManager::class.java)?.notify(NOTIFICATION_ID, buildNotification())
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    stopKeepAlive()
    super.onTaskRemoved(rootIntent)
  }

  override fun onDestroy() {
    handler.removeCallbacks(idleStop)
    if (instance === this) instance = null
    runCatching {
      ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    }
    super.onDestroy()
  }

  private fun stopKeepAlive() {
    handler.removeCallbacks(idleStop)
    runCatching {
      ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    }
    stopSelf()
  }

  private fun ensureChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = getSystemService(NotificationManager::class.java) ?: return
    if (manager.getNotificationChannel(CHANNEL_ID) != null) return
    val channel = NotificationChannel(
      CHANNEL_ID,
      "Background Connection",
      NotificationManager.IMPORTANCE_LOW,
    ).apply {
      description = "Keeps remote server connections active in the background"
      setShowBadge(false)
      setSound(null, null)
      enableVibration(false)
      enableLights(false)
    }
    manager.createNotificationChannel(channel)
  }

  private fun buildNotification(): Notification {
    val current = state
    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)?.apply {
      flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    val contentIntent = launchIntent?.let {
      PendingIntent.getActivity(
        this,
        0,
        it,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
    }
    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(resolveSmallIcon())
      .setContentTitle(current.title)
      .setContentText(current.text)
      .setOngoing(true)
      .setSilent(true)
      .setOnlyAlertOnce(true)
      .setShowWhen(false)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      .apply {
        if (contentIntent != null) setContentIntent(contentIntent)
      }
      .build()
  }

  private fun resolveSmallIcon(): Int {
    val named = resources.getIdentifier("notification_icon", "drawable", packageName)
    if (named != 0) return named
    val appIcon = applicationInfo.icon
    return if (appIcon != 0) appIcon else android.R.drawable.stat_notify_sync_noanim
  }

  internal data class State(
    val title: String = DEFAULT_TITLE,
    val text: String = DEFAULT_TEXT,
    val activeCount: Int = 0,
    val background: Boolean = false,
  )

  companion object {
    const val ACTION_START = "expo.modules.t3liquidglass.action.START_KEEP_ALIVE"
    const val ACTION_STOP = "expo.modules.t3liquidglass.action.STOP_KEEP_ALIVE"
    private const val CHANNEL_ID = "t3_connection_keepalive"
    private const val NOTIFICATION_ID = 41_301
    private const val DEFAULT_TITLE = "T3 Code"
    private const val DEFAULT_TEXT = "Background connection keep-alive active"
    internal const val IDLE_GRACE_MS = 10 * 60_000L

    /** Written by [T3KeepAliveModule] on the main thread, read by the running service. */
    @Volatile internal var state = State()

    @Volatile internal var instance: T3KeepAliveService? = null
  }
}
