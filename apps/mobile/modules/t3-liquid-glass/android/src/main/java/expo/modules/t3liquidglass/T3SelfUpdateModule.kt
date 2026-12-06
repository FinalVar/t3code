package expo.modules.t3liquidglass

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

class T3SelfUpdateModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("T3SelfUpdate")

    Events("onDownloadProgress")

    AsyncFunction("hasRoot") {
      checkSuAvailable()
    }

    AsyncFunction("downloadApk") { urls: List<String>, expectedSha256: String? ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("React context unavailable")
      val candidates = urls.map { it.trim() }.filter { it.isNotEmpty() }
      if (candidates.isEmpty()) throw IllegalArgumentException("No download URLs provided")

      val targetFile = File(context.cacheDir, "t3code-self-update.apk")
      val tempFile = File(context.cacheDir, "t3code-self-update.apk.part")
      var lastError: Exception? = null

      for (candidate in candidates) {
        try {
          if (tempFile.exists()) tempFile.delete()
          downloadWithFallback(candidate, tempFile)
          val normalizedExpected = expectedSha256?.trim()?.lowercase()?.takeIf { it.length == 64 }
          if (normalizedExpected != null) {
            val actual = sha256Hex(tempFile)
            if (actual != normalizedExpected) {
              tempFile.delete()
              throw IllegalStateException(
                "APK checksum mismatch (expected ${normalizedExpected.take(12)}, got ${actual.take(12)})"
              )
            }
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

    AsyncFunction("installAndRestart") { apkPath: String ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("React context unavailable")
      val apkFile = File(apkPath)
      if (!apkFile.isFile || apkFile.length() <= 0L) {
        throw IllegalArgumentException("APK file not found: $apkPath")
      }
      if (!checkSuAvailable()) {
        throw IllegalStateException("Root access denied (su unavailable)")
      }

      val pkg = context.packageName
      val tmpApk = "/data/local/tmp/t3code-self-update.apk"
      val quotedSrc = shellQuote(apkFile.absolutePath)
      val quotedPkg = shellQuote(pkg)

      // Copy into /data/local/tmp first so pm (system uid) can read it reliably.
      val copyCmd = "cp $quotedSrc $tmpApk && chmod 644 $tmpApk"
      val copyResult = runSu(copyCmd, 20_000)
      if (copyResult.exitCode != 0) {
        throw IllegalStateException("Failed to stage APK with root: ${copyResult.output.ifBlank { "exit ${copyResult.exitCode}" }}")
      }

      // Run pm install + relaunch in a detached root session so killing this app process mid-install does not abort it.
      val script = buildString {
        append("setsid sh -c '")
        append("sleep 0.3; ")
        append("pm install -r -d $tmpApk >/data/local/tmp/t3code-self-update.log 2>&1; ")
        append("rc=\$?; ")
        append("rm -f $tmpApk; ")
        append("if [ \"\$rc\" -eq 0 ]; then ")
        append("sleep 0.5; ")
        append("am start -n $pkg/.MainActivity >/dev/null 2>&1 || ")
        append("monkey -p $quotedPkg -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; ")
        append("fi")
        append("' </dev/null >/dev/null 2>&1 &")
      }
      val launchResult = runSu(script, 10_000)
      if (launchResult.exitCode != 0) {
        throw IllegalStateException("Failed to launch root installer: ${launchResult.output.ifBlank { "exit ${launchResult.exitCode}" }}")
      }
      true
    }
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
