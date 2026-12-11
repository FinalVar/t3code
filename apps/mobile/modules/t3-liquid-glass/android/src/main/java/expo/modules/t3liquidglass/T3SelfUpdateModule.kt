package expo.modules.t3liquidglass

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import androidx.core.content.pm.PackageInfoCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

private const val USER_AGENT = "T3Code-Android-Updater/1.0"
private const val CONNECT_TIMEOUT_MS = 12_000
private const val READ_TIMEOUT_MS = 20_000
private const val PARALLEL_THREADS = 6
private const val MIN_PARALLEL_BYTES = 2L * 1024L * 1024L
// How long a detached root `pm install` may take before the system installer takes over.
private const val ROOT_INSTALL_TIMEOUT_MS = 180_000L
private const val ROOT_RESULT_FILE = "t3code-self-update.result"
private val SHA256_HEX = Regex("^[0-9a-f]{64}$")

class T3SelfUpdateModule : Module() {
  /** Runs when the user comes back from granting (or not) "install unknown apps". */
  @Volatile private var afterPermission: (() -> Unit)? = null

  /** The system install whose confirm screen is up, settled by its status broadcast. */
  @Volatile private var confirming: SystemInstall? = null

  private class SystemInstall(
    val context: Context,
    val sessionId: Int,
    val promise: Promise,
    val receiver: BroadcastReceiver,
  ) {
    val settled = AtomicBoolean(false)

    fun settle(block: (Promise) -> Unit) {
      if (!settled.compareAndSet(false, true)) return
      runCatching { context.unregisterReceiver(receiver) }
      block(promise)
    }
  }

  override fun definition() = ModuleDefinition {
    Name("T3SelfUpdate")

    Events("onDownloadProgress")

    OnActivityEntersForeground {
      afterPermission?.let { resume ->
        afterPermission = null
        resume()
      }
      // Back in the app with the confirm screen gone. It reports cancel and failure itself, but
      // when it is dismissed some other way the session would stay open and the update spin.
      confirming?.let { install ->
        Handler(Looper.getMainLooper()).postDelayed({
          if (confirming === install && !install.settled.get()) {
            confirming = null
            runCatching { install.context.packageManager.packageInstaller.abandonSession(install.sessionId) }
            install.settle { it.reject("ERR_INSTALL_CANCELLED", "Install cancelled", null) }
          }
        }, 2_000L)
      }
    }

    AsyncFunction("hasRoot") {
      checkSuAvailable()
    }

    AsyncFunction("downloadApk") { urls: List<String>, expectedSha256: String ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("React context unavailable")
      val candidates = urls.map { it.trim() }.filter { it.isNotEmpty() }
      if (candidates.isEmpty()) throw IllegalArgumentException("No download URLs provided")
      // Mirrors relay the APK, so nothing installs without the checksum the release published.
      val expected = expectedSha256.trim().lowercase()
      if (!SHA256_HEX.matches(expected)) throw IllegalArgumentException("Release has no valid SHA-256")

      val targetFile = File(context.cacheDir, "t3code-self-update.apk")
      val tempFile = File(context.cacheDir, "t3code-self-update.apk.part")
      var lastError: Exception? = null

      for (candidate in candidates) {
        try {
          if (tempFile.exists()) tempFile.delete()
          downloadWithFallback(candidate, tempFile)
          val actual = sha256Hex(tempFile)
          if (actual != expected) {
            tempFile.delete()
            throw IllegalStateException(
              "APK checksum mismatch (expected ${expected.take(12)}, got ${actual.take(12)})"
            )
          }
          if (targetFile.exists()) targetFile.delete()
          if (!tempFile.renameTo(targetFile)) {
            tempFile.copyTo(targetFile, overwrite = true)
            tempFile.delete()
          }
          return@AsyncFunction targetFile.absolutePath
        } catch (err: Exception) {
          lastError = err
          tempFile.delete()
        }
      }
      throw lastError ?: IllegalStateException("Download failed")
    }

    // Root: silent `pm install`, then relaunch. Settles once the install finishes (success also kills
    // this process); rejects when root is missing or pm fails so the caller can fall back.
    AsyncFunction("installAndRestart") { apkPath: String, promise: Promise ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("React context unavailable")
      val apkFile = requireApk(apkPath)
      runInBackground("T3SelfUpdate-root", promise, "ERR_ROOT_INSTALL") {
        verifyUpdateApk(context, apkFile)
        installWithRoot(context, apkFile)
        promise.resolve(true)
      }
    }

    // No root: hand the APK to the system installer, which asks the user to confirm (and, the first
    // time, to allow installs from this app). Rejects with ERR_INSTALL_CANCELLED when they back out.
    AsyncFunction("installWithSystem") { apkPath: String, promise: Promise ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("React context unavailable")
      val apkFile = requireApk(apkPath)
      runInBackground("T3SelfUpdate-system", promise, "ERR_INSTALL") {
        verifyUpdateApk(context, apkFile)
        installWithSystem(context, apkFile, promise)
      }
    }
  }

  private fun requireApk(apkPath: String): File {
    val apkFile = File(apkPath)
    if (!apkFile.isFile || apkFile.length() <= 0L) {
      throw IllegalArgumentException("APK file not found: $apkPath")
    }
    return apkFile
  }

  /**
   * Refuses an APK that is not a newer build of this app signed by its key (or a key it rotated
   * to). The system checks the signature too, but this fails before root or the installer opens.
   */
  private fun verifyUpdateApk(context: Context, apkFile: File) {
    val pm = context.packageManager
    val archive = archivePackageInfo(pm, apkFile)
      ?: throw IllegalStateException("The download is not a valid APK")
    if (archive.packageName != context.packageName) {
      throw IllegalStateException("The APK is for ${archive.packageName}, not this app")
    }
    val installed = installedPackageInfo(pm, context.packageName)
    val installedVersion = PackageInfoCompat.getLongVersionCode(installed)
    val archiveVersion = PackageInfoCompat.getLongVersionCode(archive)
    if (archiveVersion <= installedVersion) {
      throw IllegalStateException("The APK ($archiveVersion) is not newer than this build ($installedVersion)")
    }
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return
    val installedSigners = installed.signingInfo?.apkContentsSigners.orEmpty().map { it.toByteArray().toList() }
    val archiveInfo = archive.signingInfo ?: throw IllegalStateException("The APK is not signed")
    val archiveCertificates =
      (if (archiveInfo.hasMultipleSigners()) archiveInfo.apkContentsSigners else archiveInfo.signingCertificateHistory)
        .orEmpty()
        .map { it.toByteArray().toList() }
    if (installedSigners.isEmpty() || !archiveCertificates.containsAll(installedSigners)) {
      throw IllegalStateException("The APK is not signed by this app's key")
    }
  }

  private fun archivePackageInfo(pm: PackageManager, apkFile: File): PackageInfo? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      pm.getPackageArchiveInfo(
        apkFile.absolutePath,
        PackageManager.PackageInfoFlags.of(PackageManager.GET_SIGNING_CERTIFICATES.toLong()),
      )
    } else {
      @Suppress("DEPRECATION")
      pm.getPackageArchiveInfo(apkFile.absolutePath, signingFlags())
    }

  private fun installedPackageInfo(pm: PackageManager, packageName: String): PackageInfo =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      pm.getPackageInfo(
        packageName,
        PackageManager.PackageInfoFlags.of(PackageManager.GET_SIGNING_CERTIFICATES.toLong()),
      )
    } else {
      @Suppress("DEPRECATION")
      pm.getPackageInfo(packageName, signingFlags())
    }

  @Suppress("DEPRECATION")
  private fun signingFlags(): Int =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES

  // Installs wait minutes at most; keep them off the shared module queue.
  private fun runInBackground(name: String, promise: Promise, errorCode: String, block: () -> Unit) {
    Thread {
      try {
        block()
      } catch (err: Exception) {
        promise.reject(errorCode, err.message ?: "Install failed", err)
      }
    }.apply { this.name = name }.start()
  }

  private fun installWithRoot(context: Context, apkFile: File) {
    if (!checkSuAvailable()) {
      throw IllegalStateException("Root access denied (su unavailable)")
    }

    val pkg = context.packageName
    val tmpApk = "/data/local/tmp/t3code-self-update.apk"
    val resultFile = File(context.cacheDir, ROOT_RESULT_FILE)
    resultFile.delete()
    val quotedSrc = shellQuote(apkFile.absolutePath)
    val quotedPkg = shellQuote(pkg)

    // Copy into /data/local/tmp first so pm (system uid) can read it reliably.
    val copyCmd = "cp $quotedSrc $tmpApk && chmod 644 $tmpApk"
    val copyResult = runSu(copyCmd, 20_000)
    if (copyResult.exitCode != 0) {
      throw IllegalStateException("Failed to stage APK with root: ${copyResult.output.ifBlank { "exit ${copyResult.exitCode}" }}")
    }

    // Run pm install + relaunch in a detached root session so killing this app process mid-install
    // does not abort it. The exit code and pm's last words land in the app's cache for us to read.
    // The inner script is quoted once more as a whole for `sh -c`.
    val log = "/data/local/tmp/t3code-self-update.log"
    val inner = buildString {
      append("sleep 0.3; ")
      append("pm install -r $tmpApk >$log 2>&1; ")
      append("rc=\$?; ")
      append("rm -f $tmpApk; ")
      append("{ echo \$rc; tail -n 3 $log; } >${shellQuote(resultFile.absolutePath)}; ")
      append("chmod 644 ${shellQuote(resultFile.absolutePath)}; ")
      append("if [ \"\$rc\" -eq 0 ]; then ")
      append("sleep 0.5; ")
      append("am start -n ${shellQuote("$pkg/.MainActivity")} >/dev/null 2>&1 || ")
      append("monkey -p $quotedPkg -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; ")
      append("fi")
    }
    val script = "setsid sh -c ${shellQuote(inner)} </dev/null >/dev/null 2>&1 &"
    val launchResult = runSu(script, 10_000)
    if (launchResult.exitCode != 0) {
      throw IllegalStateException("Failed to launch root installer: ${launchResult.output.ifBlank { "exit ${launchResult.exitCode}" }}")
    }

    // A successful install kills this process; a failed one leaves a non-zero exit code behind.
    val deadline = System.currentTimeMillis() + ROOT_INSTALL_TIMEOUT_MS
    while (System.currentTimeMillis() < deadline) {
      Thread.sleep(500L)
      val lines = readRootResult(resultFile) ?: continue
      val rc = lines.firstOrNull()?.trim()?.toIntOrNull() ?: continue
      if (rc == 0) return
      val detail = lines.drop(1).joinToString(" ").trim()
      throw IllegalStateException("pm install failed ($rc)${if (detail.isEmpty()) "" else ": $detail"}")
    }
    throw IllegalStateException("Root install timed out")
  }

  private fun readRootResult(file: File): List<String>? {
    if (!file.exists()) return null
    return try {
      file.readLines().filter { it.isNotBlank() }.takeIf { it.isNotEmpty() }
    } catch (_: Exception) {
      runCatching { runSu("cat ${shellQuote(file.absolutePath)}", 6_000) }
        .getOrNull()
        ?.takeIf { it.exitCode == 0 }
        ?.output
        ?.lines()
        ?.filter { it.isNotBlank() }
        ?.takeIf { it.isNotEmpty() }
    }
  }

  private fun installWithSystem(context: Context, apkFile: File, promise: Promise) {
    // Without "install unknown apps" the system installer sends the user to Settings itself and
    // then loses the session, so ask for it first and commit once they are back.
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !context.packageManager.canRequestPackageInstalls()) {
      val activity = appContext.currentActivity
        ?: throw IllegalStateException("No activity to ask for install permission")
      afterPermission = {
        if (context.packageManager.canRequestPackageInstalls()) {
          runInBackground("T3SelfUpdate-system", promise, "ERR_INSTALL") {
            commitSystemInstall(context, apkFile, promise)
          }
        } else {
          promise.reject("ERR_INSTALL_CANCELLED", "Install permission not granted", null)
        }
      }
      activity.runOnUiThread {
        activity.startActivity(
          Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}")),
        )
      }
      return
    }
    commitSystemInstall(context, apkFile, promise)
  }

  private fun commitSystemInstall(context: Context, apkFile: File, promise: Promise) {
    val installer = context.packageManager.packageInstaller
    val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
      setAppPackageName(context.packageName)
      setSize(apkFile.length())
    }
    val sessionId = installer.createSession(params)
    val action = "${context.packageName}.T3_SELF_UPDATE_STATUS"
    lateinit var install: SystemInstall

    val receiver = object : BroadcastReceiver() {
      override fun onReceive(receiverContext: Context, intent: Intent) {
        if (intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1) != sessionId) return
        val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
          val confirm = confirmIntent(intent)
          if (confirm != null) {
            confirming = install
            val activity = appContext.currentActivity
            if (activity != null) {
              activity.startActivity(confirm)
            } else {
              receiverContext.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
            return
          }
        }
        if (confirming === install) confirming = null
        install.settle { promise ->
          when (status) {
            PackageInstaller.STATUS_SUCCESS -> promise.resolve(true)
            PackageInstaller.STATUS_FAILURE_ABORTED ->
              promise.reject("ERR_INSTALL_CANCELLED", "Install cancelled", null)
            else -> promise.reject(
              "ERR_INSTALL",
              intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: "Install failed ($status)",
              null,
            )
          }
        }
      }
    }
    install = SystemInstall(context, sessionId, promise, receiver)
    val filter = IntentFilter(action)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      context.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
    } else {
      @Suppress("UnspecifiedRegisterReceiverFlag")
      context.registerReceiver(receiver, filter)
    }

    try {
      installer.openSession(sessionId).use { session ->
        session.openWrite("base.apk", 0, apkFile.length()).use { out ->
          apkFile.inputStream().use { input -> input.copyTo(out, 64 * 1024) }
          session.fsync(out)
        }
        val statusIntent = Intent(action).setPackage(context.packageName)
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or
          (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0)
        val pending = PendingIntent.getBroadcast(context, sessionId, statusIntent, flags)
        session.commit(pending.intentSender)
      }
    } catch (err: Exception) {
      install.settled.set(true)
      runCatching { context.unregisterReceiver(receiver) }
      runCatching { installer.abandonSession(sessionId) }
      throw err
    }
  }

  private fun confirmIntent(intent: Intent): Intent? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
    } else {
      @Suppress("DEPRECATION")
      intent.getParcelableExtra(Intent.EXTRA_INTENT)
    }

  private data class ProbeResult(
    val finalUrl: String,
    val totalBytes: Long,
    val supportsRange: Boolean,
  )

  private fun probeUrl(rawUrl: String): ProbeResult {
    var currentUrl = rawUrl
    for (hop in 0 until 8) {
      val conn = openConnection(currentUrl, "GET")
      conn.setRequestProperty("Range", "bytes=0-0")
      try {
        val code = conn.responseCode
        if (code in 300..399) {
          val location = conn.getHeaderField("Location")
            ?: throw IllegalStateException("Redirect without Location ($code)")
          currentUrl = URL(URL(currentUrl), location).toString()
          continue
        }
        if (code == HttpURLConnection.HTTP_PARTIAL) {
          val contentRange = conn.getHeaderField("Content-Range")
          val total = contentRange?.substringAfter('/')?.toLongOrNull() ?: -1L
          return ProbeResult(currentUrl, total, total > 0L)
        }
        if (code == HttpURLConnection.HTTP_OK) {
          val total = conn.contentLengthLong
          val acceptRanges = conn.getHeaderField("Accept-Ranges")?.lowercase() == "bytes"
          return ProbeResult(currentUrl, total, acceptRanges && total > 0L)
        }
        throw IllegalStateException("HTTP $code from $currentUrl")
      } finally {
        conn.disconnect()
      }
    }
    throw IllegalStateException("Too many redirects")
  }

  private fun downloadWithFallback(rawUrl: String, dest: File) {
    val probe = probeUrl(rawUrl)
    val startNs = System.nanoTime()
    val downloaded = AtomicLong(0L)
    val lastEmitMs = AtomicLong(0L)

    fun maybeEmit(force: Boolean = false) {
      val nowMs = System.currentTimeMillis()
      val prev = lastEmitMs.get()
      if (!force && nowMs - prev < 150L) return
      if (!force && !lastEmitMs.compareAndSet(prev, nowMs)) return
      val bytes = downloaded.get()
      val elapsedSec = ((System.nanoTime() - startNs) / 1_000_000_000.0).coerceAtLeast(0.05)
      val speed = (bytes / elapsedSec).toLong()
      val total = probe.totalBytes
      val percent = if (total > 0L) ((bytes * 100.0) / total).coerceIn(0.0, 100.0) else 0.0
      sendEvent(
        "onDownloadProgress",
        mapOf(
          "downloadedBytes" to bytes.toDouble(),
          "totalBytes" to total.toDouble(),
          "speedBytesPerSec" to speed.toDouble(),
          "percent" to percent,
        ),
      )
    }

    if (probe.supportsRange && probe.totalBytes >= MIN_PARALLEL_BYTES) {
      RandomAccessFile(dest, "rw").use { raf -> raf.setLength(probe.totalBytes) }
      val chunkCount = PARALLEL_THREADS
      val chunkSize = (probe.totalBytes + chunkCount - 1L) / chunkCount
      val executor = Executors.newFixedThreadPool(chunkCount)
      val cancelled = AtomicBoolean(false)
      try {
        val tasks = (0 until chunkCount).mapNotNull { idx ->
          val rangeStart = idx * chunkSize
          if (rangeStart >= probe.totalBytes) return@mapNotNull null
          val rangeEnd = minOf(probe.totalBytes - 1L, rangeStart + chunkSize - 1L)
          Callable {
            downloadChunk(probe.finalUrl, dest, rangeStart, rangeEnd, downloaded, cancelled) {
              maybeEmit(false)
            }
          }
        }
        val futures = tasks.map { executor.submit(it) }
        for (future in futures) {
          future.get()
        }
      } catch (err: Exception) {
        cancelled.set(true)
        throw err
      } finally {
        executor.shutdownNow()
      }
      maybeEmit(true)
      return
    }

    // Single-stream fallback
    val conn = openConnection(probe.finalUrl, "GET")
    try {
      val code = conn.responseCode
      if (code !in 200..299) throw IllegalStateException("HTTP $code")
      val buf = ByteArray(64 * 1024)
      conn.inputStream.use { input ->
        dest.outputStream().use { out ->
          while (true) {
            val n = input.read(buf)
            if (n < 0) break
            out.write(buf, 0, n)
            downloaded.addAndGet(n.toLong())
            maybeEmit(false)
          }
        }
      }
      maybeEmit(true)
    } finally {
      conn.disconnect()
    }
  }

  private fun downloadChunk(
    url: String,
    dest: File,
    start: Long,
    end: Long,
    downloaded: AtomicLong,
    cancelled: AtomicBoolean,
    onProgress: () -> Unit,
  ) {
    var cursor = start
    var attempt = 0
    val buf = ByteArray(64 * 1024)
    while (cursor <= end) {
      if (cancelled.get()) throw InterruptedException("Cancelled")
      val conn = openConnection(url, "GET")
      conn.setRequestProperty("Range", "bytes=$cursor-$end")
      try {
        val code = conn.responseCode
        if (code != HttpURLConnection.HTTP_PARTIAL && !(cursor == 0L && code == HttpURLConnection.HTTP_OK)) {
          throw IllegalStateException("Range HTTP $code for bytes=$cursor-$end")
        }
        RandomAccessFile(dest, "rw").use { raf ->
          raf.seek(cursor)
          conn.inputStream.use { input ->
            while (cursor <= end) {
              if (cancelled.get()) throw InterruptedException("Cancelled")
              val remaining = (end - cursor + 1L).coerceAtMost(buf.size.toLong()).toInt()
              val n = input.read(buf, 0, remaining)
              if (n < 0) break
              raf.write(buf, 0, n)
              cursor += n
              downloaded.addAndGet(n.toLong())
              onProgress()
            }
          }
        }
      } catch (err: Exception) {
        attempt += 1
        if (attempt >= 3 || cancelled.get()) throw err
        Thread.sleep(400L * attempt)
      } finally {
        conn.disconnect()
      }
    }
  }

  private fun openConnection(url: String, method: String): HttpURLConnection {
    val conn = URL(url).openConnection() as HttpURLConnection
    conn.requestMethod = method
    conn.instanceFollowRedirects = false
    conn.connectTimeout = CONNECT_TIMEOUT_MS
    conn.readTimeout = READ_TIMEOUT_MS
    conn.setRequestProperty("User-Agent", USER_AGENT)
    conn.setRequestProperty("Accept-Encoding", "identity")
    return conn
  }

  private fun sha256Hex(file: File): String {
    val digest = MessageDigest.getInstance("SHA-256")
    val buf = ByteArray(64 * 1024)
    file.inputStream().use { input ->
      while (true) {
        val n = input.read(buf)
        if (n < 0) break
        digest.update(buf, 0, n)
      }
    }
    return digest.digest().joinToString("") { "%02x".format(it) }
  }

  private data class ShellResult(val exitCode: Int, val output: String)

  private fun checkSuAvailable(): Boolean {
    return try {
      val res = runSu("id -u", 6_000)
      res.exitCode == 0 && res.output.trim() == "0"
    } catch (_: Exception) {
      false
    }
  }

  private fun runSu(command: String, timeoutMs: Long): ShellResult {
    val process = ProcessBuilder("su", "-c", command)
      .redirectErrorStream(true)
      .start()
    val finished = process.waitFor(timeoutMs, TimeUnit.MILLISECONDS)
    if (!finished) {
      process.destroyForcibly()
      throw IllegalStateException("Root command timed out")
    }
    val output = process.inputStream.bufferedReader().readText().trim()
    return ShellResult(process.exitValue(), output)
  }

  private fun shellQuote(value: String): String = "'" + value.replace("'", "'\\''") + "'"
}
