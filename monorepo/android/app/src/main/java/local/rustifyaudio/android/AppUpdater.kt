package local.rustifyaudio.android

import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.URL
import java.security.MessageDigest
import javax.net.ssl.HttpsURLConnection

data class AndroidUpdateInfo(
    val latestVersion: String,
    val downloadUrl: String,
    val sha256Url: String?
)

/**
 * Zero-dependency HTTPS GitHub Releases updater with strict host allowlist
 * and SHA-256 verification before launching Android's package installer.
 */
object AppUpdater {
    private const val API_URL =
        "https://api.github.com/repos/abdelghani-dari/RustifyAudio/releases/latest"
    private const val APK_ASSET_NAME = "rustifyAudio-android.apk"
    private const val CHECKSUM_ASSET_NAME = "SHA256SUMS.txt"
    private const val ALLOWED_RELEASE_PREFIX =
        "https://github.com/abdelghani-dari/RustifyAudio/releases/"
    private const val ALLOWED_CDN_PREFIX = "https://objects.githubusercontent.com/"
    private const val ALLOWED_RELEASE_ASSETS_CDN =
        "https://release-assets.githubusercontent.com/"

    private fun isAllowedUrl(url: String): Boolean {
        return url.startsWith(ALLOWED_RELEASE_PREFIX) ||
            url.startsWith(ALLOWED_CDN_PREFIX) ||
            url.startsWith(ALLOWED_RELEASE_ASSETS_CDN)
    }

    private fun parseSemver(raw: String): Triple<Int, Int, Int> {
        val parts = raw.trim().trimStart('v', 'V')
            .split('.', '-', '+')
            .mapNotNull { it.toIntOrNull() }
        return Triple(
            parts.getOrElse(0) { 0 },
            parts.getOrElse(1) { 0 },
            parts.getOrElse(2) { 0 }
        )
    }

    private fun isNewer(latest: String, current: String): Boolean {
        val l = parseSemver(latest)
        val c = parseSemver(current)
        if (l.first != c.first) return l.first > c.first
        if (l.second != c.second) return l.second > c.second
        return l.third > c.third
    }

    fun checkLatestRelease(): AndroidUpdateInfo? {
        val conn = (URL(API_URL).openConnection() as HttpsURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 8_000
            readTimeout = 10_000
            setRequestProperty("Accept", "application/vnd.github+json")
            setRequestProperty("User-Agent", "rustifyAudio-android/${BuildConfig.VERSION_NAME}")
        }
        try {
            if (conn.responseCode !in 200..299) return null
            val body = conn.inputStream.bufferedReader().use { it.readText() }
            val json = JSONObject(body)
            val latest = json.optString("tag_name", "").trim().trimStart('v', 'V')
            if (latest.isEmpty() || !isNewer(latest, BuildConfig.VERSION_NAME)) return null

            val assets = json.optJSONArray("assets") ?: return null
            var apkUrl: String? = null
            var shaUrl: String? = null
            for (i in 0 until assets.length()) {
                val item = assets.optJSONObject(i) ?: continue
                val name = item.optString("name", "")
                val url = item.optString("browser_download_url", "")
                if (name == APK_ASSET_NAME && isAllowedUrl(url)) {
                    apkUrl = url
                } else if (name == CHECKSUM_ASSET_NAME && isAllowedUrl(url)) {
                    shaUrl = url
                }
            }
            val validApkUrl = apkUrl ?: return null
            return AndroidUpdateInfo(latest, validApkUrl, shaUrl)
        } catch (_: Exception) {
            return null
        } finally {
            conn.disconnect()
        }
    }

    private fun openVerifiedHttps(urlStr: String): HttpsURLConnection {
        var currentUrl = urlStr
        var redirects = 0
        while (redirects < 5) {
            require(isAllowedUrl(currentUrl)) { "Blocked untrusted download host." }
            val conn = (URL(currentUrl).openConnection() as HttpsURLConnection).apply {
                instanceFollowRedirects = false
                connectTimeout = 10_000
                readTimeout = 60_000
                setRequestProperty("User-Agent", "rustifyAudio-android/${BuildConfig.VERSION_NAME}")
            }
            val code = conn.responseCode
            if (code in 301..308) {
                val next = conn.getHeaderField("Location")
                conn.disconnect()
                require(!next.isNullOrBlank()) { "Redirect missing Location header." }
                currentUrl = next
                redirects++
                continue
            }
            require(code in 200..299) { "HTTP $code while downloading update." }
            return conn
        }
        throw IllegalStateException("Too many redirects while downloading update.")
    }

    private fun fetchExpectedSha256(shaUrl: String): String? {
        val conn = openVerifiedHttps(shaUrl)
        return try {
            val text = conn.inputStream.bufferedReader().use { it.readText() }
            text.lineSequence().firstNotNullOfOrNull { line ->
                val tokens = line.trim().split(Regex("\\s+"))
                if (tokens.size >= 2) {
                    val hash = tokens[0].lowercase()
                    val name = tokens[1].trimStart('*')
                    if (name == APK_ASSET_NAME && hash.length == 64) hash else null
                } else {
                    null
                }
            }
        } finally {
            conn.disconnect()
        }
    }

    fun downloadAndInstall(context: Context, info: AndroidUpdateInfo): Intent {
        val expectedHash = info.sha256Url?.let { fetchExpectedSha256(it) }
        val updatesDir = File(context.cacheDir, "updates").apply { mkdirs() }
        val apkFile = File(updatesDir, APK_ASSET_NAME)

        val conn = openVerifiedHttps(info.downloadUrl)
        val digest = MessageDigest.getInstance("SHA-256")
        try {
            conn.inputStream.use { input ->
                FileOutputStream(apkFile).use { output ->
                    val buffer = ByteArray(32 * 1024)
                    while (true) {
                        val read = input.read(buffer)
                        if (read <= 0) break
                        output.write(buffer, 0, read)
                        digest.update(buffer, 0, read)
                    }
                    output.flush()
                }
            }
        } finally {
            conn.disconnect()
        }

        if (expectedHash != null) {
            val actualHash = digest.digest().joinToString("") { "%02x".format(it) }
            if (actualHash != expectedHash) {
                apkFile.delete()
                throw SecurityException("Update SHA-256 verification failed.")
            }
        }

        val contentUri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            apkFile
        )

        return Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(contentUri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
    }
}
