package expo.modules.t3liquidglass

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat

/**
 * Low-priority foreground service that keeps Android/OEM power managers (such as ColorOS) from
 * freezing the process and tearing down active WebSocket sessions while the app is in background.
 * It does not hold a CPU WakeLock; native OkHttp WebSocket ping frames keep NAT/Tailscale warm.
 */
class T3KeepAliveService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      stopKeepAlive()
      return START_NOT_STICKY
    }
    val title = intent?.getStringExtra(EXTRA_TITLE)?.takeIf { it.isNotBlank() } ?: DEFAULT_TITLE
    val subtitle =
      intent?.getStringExtra(EXTRA_SUBTITLE)?.takeIf { it.isNotBlank() } ?: DEFAULT_SUBTITLE
    ensureChannel()
    val notification = buildNotification(title, subtitle)
    val serviceType =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
      } else {
        0
      }
    runCatching {
      ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, serviceType)
    }.onFailure {
      stopSelf()
    }
    return START_NOT_STICKY
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    stopKeepAlive()
    super.onTaskRemoved(rootIntent)
  }

  override fun onDestroy() {
    runCatching {
      ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    }
    super.onDestroy()
  }

  private fun stopKeepAlive() {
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

  private fun buildNotification(title: String, subtitle: String): Notification {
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
      .setContentTitle(title)
      .setContentText(subtitle)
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

  companion object {
    const val ACTION_START = "expo.modules.t3liquidglass.action.START_KEEP_ALIVE"
    const val ACTION_STOP = "expo.modules.t3liquidglass.action.STOP_KEEP_ALIVE"
    const val EXTRA_TITLE = "title"
    const val EXTRA_SUBTITLE = "subtitle"
    private const val CHANNEL_ID = "t3_connection_keepalive"
    private const val NOTIFICATION_ID = 41_301
    private const val DEFAULT_TITLE = "T3 Code"
    private const val DEFAULT_SUBTITLE = "Background connection keep-alive active"
  }
}
