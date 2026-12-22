package local.rustifyaudio.android

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import java.util.concurrent.Executors

/**
 * Ultra-minimalist dark obsidian Android sender:
 * rustifyAudio logo, crisp rounded icon buttons with luminous edges,
 * optimal 48 kHz audio defaults, and optional floating in-app updater.
 */
class MainActivity : AppCompatActivity() {

    private var currentConfig: PairingConfig? = null
    private var useMicMode: Boolean = false
    private var availableUpdate: AndroidUpdateInfo? = null
    private var isUpdating: Boolean = false

    private val ioExecutor = Executors.newSingleThreadExecutor()

    private lateinit var statusView: TextView
    private lateinit var endpointView: TextView
    private lateinit var systemChip: LinearLayout
    private lateinit var micChip: LinearLayout
    private lateinit var systemLabel: TextView
    private lateinit var micLabel: TextView
    private lateinit var stopButton: LinearLayout
    private lateinit var updateBar: LinearLayout
    private lateinit var updateLabel: TextView

    private val requestPermissionsLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { granted ->
        if (granted[Manifest.permission.CAMERA] == true) {
            launchQrScanner()
        } else {
            setStatus("Permissions required", "#FCA5A5")
        }
    }

    private val qrLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            @Suppress("DEPRECATION")
            val cfg = result.data?.getSerializableExtra(QrScannerActivity.EXTRA_PAIRING_CONFIG) as? PairingConfig
            if (cfg != null) {
                currentConfig = cfg
                beginStreaming(cfg)
            }
        }
    }

    private val projectionLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val cfg = currentConfig ?: return@registerForActivityResult
        if (result.resultCode == Activity.RESULT_OK && result.data != null) {
            startBridgeService(cfg, useMic = false, projCode = result.resultCode, projData = result.data)
        } else {
            setStatus("Capture cancelled", "#A1A1AA")
        }
    }

    private fun dp(value: Int): Int {
        return TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            resources.displayMetrics
        ).toInt()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.statusBarColor = Color.parseColor("#09090B")
        window.navigationBarColor = Color.parseColor("#09090B")
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }

        val outerFrame = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#09090B"))
        }

        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(dp(24), dp(52), dp(24), dp(36))
        }

        // Top Brand Identity (Logo + Wordmark + Minimal Status)
        val headerGroup = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
        }

        val logoView = ImageView(this).apply {
            setImageResource(R.drawable.ic_brand_logo)
            contentDescription = "rustifyAudio"
        }
        headerGroup.addView(logoView, LinearLayout.LayoutParams(dp(68), dp(68)))

        val brandTitle = TextView(this).apply {
            text = "rustifyAudio"
            setTextColor(Color.parseColor("#FAFAFA"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 24f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
            letterSpacing = -0.02f
            setPadding(0, dp(16), 0, 0)
        }
        headerGroup.addView(brandTitle)

        statusView = TextView(this).apply {
            text = "Ready"
            setTextColor(Color.parseColor("#A1A1AA"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            setPadding(0, dp(8), 0, 0)
        }
        headerGroup.addView(statusView)

        endpointView = TextView(this).apply {
            text = ""
            visibility = View.GONE
            setTextColor(Color.parseColor("#FB923C"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            typeface = Typeface.MONOSPACE
            setPadding(0, dp(6), 0, 0)
        }
        headerGroup.addView(endpointView)

        content.addView(
            headerGroup,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        )

        // Flexible spacer pushes controls cleanly into ergonomic thumb zone
        content.addView(
            View(this),
            LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f)
        )

        // Thumb-Zone Controls Container
        val controls = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }

        // Clean 2-Option Segmented Audio Source Selector
        val segmentShell = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            background = roundedSurface(
                fillHex = "#111116",
                strokeHex = "#262630",
                radiusDp = 16
            )
            setPadding(dp(5), dp(5), dp(5), dp(5))
        }

        val (sysBtn, sysLbl) = buildSegmentButton(R.drawable.ic_speaker, "System") {
            if (useMicMode) {
                useMicMode = false
                refreshSourceChips()
                currentConfig?.takeIf { AudioBridgeService.isStreaming }?.let { beginStreaming(it) }
            }
        }
        systemChip = sysBtn
        systemLabel = sysLbl

        val (micBtn, micLbl) = buildSegmentButton(R.drawable.ic_mic, "Mic") {
            if (!useMicMode) {
                useMicMode = true
                refreshSourceChips()
                currentConfig?.takeIf { AudioBridgeService.isStreaming }?.let { beginStreaming(it) }
            }
        }
        micChip = micBtn
        micLabel = micLbl

        segmentShell.addView(
            systemChip,
            LinearLayout.LayoutParams(0, dp(48), 1f).apply { marginEnd = dp(4) }
        )
        segmentShell.addView(
            micChip,
            LinearLayout.LayoutParams(0, dp(48), 1f).apply { marginStart = dp(4) }
        )
        controls.addView(
            segmentShell,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        )

        // Primary Rounded Gradient CTA Button: Scan QR
        val scanButton = buildPrimaryGradientButton(R.drawable.ic_qr_scan, "Scan QR") {
            ensurePermissionsAndScan()
        }
        controls.addView(
            scanButton,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(58)
            ).apply { topMargin = dp(14) }
        )

        // Clean Secondary Rounded Stop Button
        stopButton = buildSecondaryStopButton {
            stopBridgeService()
        }
        controls.addView(
            stopButton,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(52)
            ).apply { topMargin = dp(12) }
        )

        content.addView(
            controls,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply { bottomMargin = dp(52) }
        )

        outerFrame.addView(
            content,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )

        // Optional Floating In-App Update Button (Hidden until a newer GitHub Release exists)
        updateBar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            visibility = View.GONE
            background = roundedSurface(
                fillHex = "#16161D",
                strokeHex = "#FB923C",
                radiusDp = 24,
                strokeWidthDp = 1
            )
            setPadding(dp(18), dp(11), dp(10), dp(11))
            elevation = dp(8).toFloat()
        }

        val updateAction = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            isClickable = true
            isFocusable = true
            setOnClickListener { triggerInAppUpdate() }
        }

        val updateIcon = ImageView(this).apply {
            setImageResource(R.drawable.ic_update)
        }
        updateAction.addView(
            updateIcon,
            LinearLayout.LayoutParams(dp(18), dp(18)).apply { marginEnd = dp(10) }
        )

        updateLabel = TextView(this).apply {
            text = "Update"
            setTextColor(Color.parseColor("#FAFAFA"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
        }
        updateAction.addView(updateLabel)

        val dismissBtn = TextView(this).apply {
            text = "×"
            setTextColor(Color.parseColor("#8E8E98"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
            gravity = Gravity.CENTER
            setPadding(dp(12), dp(2), dp(8), dp(2))
            setOnClickListener {
                if (!isUpdating) updateBar.visibility = View.GONE
            }
        }

        updateBar.addView(updateAction)
        updateBar.addView(dismissBtn)

        outerFrame.addView(
            updateBar,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
            ).apply { bottomMargin = dp(20) }
        )

        refreshSourceChips()
        refreshStopState(AudioBridgeService.isStreaming)
        setContentView(outerFrame)
        checkForUpdatesQuietly()
    }

    override fun onDestroy() {
        super.onDestroy()
        ioExecutor.shutdownNow()
    }

    private fun roundedSurface(
        fillHex: String,
        strokeHex: String,
        radiusDp: Int,
        strokeWidthDp: Int = 1
    ): GradientDrawable {
        return GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = dp(radiusDp).toFloat()
            setColor(Color.parseColor(fillHex))
            setStroke(dp(strokeWidthDp), Color.parseColor(strokeHex))
        }
    }

    private fun buildPrimaryGradientButton(
        iconRes: Int,
        labelText: String,
        onClick: () -> Unit
    ): LinearLayout {
        val gradientBg = GradientDrawable(
            GradientDrawable.Orientation.LEFT_RIGHT,
            intArrayOf(
                Color.parseColor("#FDBA74"),
                Color.parseColor("#FB923C"),
                Color.parseColor("#EA580C")
            )
        ).apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = dp(16).toFloat()
            setStroke(dp(1), Color.parseColor("#80FFF7ED"))
        }

        val btn = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            background = LayerDrawable(arrayOf(gradientBg))
            isClickable = true
            isFocusable = true
            elevation = dp(6).toFloat()
            setPadding(dp(20), 0, dp(20), 0)
            setOnClickListener { onClick() }
        }
        attachPressFeedback(btn)

        val icon = ImageView(this).apply {
            setImageResource(iconRes)
        }
        btn.addView(
            icon,
            LinearLayout.LayoutParams(dp(20), dp(20)).apply { marginEnd = dp(12) }
        )

        val text = TextView(this).apply {
            text = labelText
            setTextColor(Color.parseColor("#09090B"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
        }
        btn.addView(text)
        return btn
    }

    private fun buildSegmentButton(
        iconRes: Int,
        labelText: String,
        onClick: () -> Unit
    ): Pair<LinearLayout, TextView> {
        val btn = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            isClickable = true
            isFocusable = true
            setOnClickListener { onClick() }
        }
        attachPressFeedback(btn)

        val icon = ImageView(this).apply {
            setImageResource(iconRes)
        }
        btn.addView(
            icon,
            LinearLayout.LayoutParams(dp(17), dp(17)).apply { marginEnd = dp(10) }
        )

        val label = TextView(this).apply {
            text = labelText
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
        }
        btn.addView(label)
        return btn to label
    }

    private fun buildSecondaryStopButton(onClick: () -> Unit): LinearLayout {
        val btn = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            isClickable = true
            isFocusable = true
            setPadding(dp(20), 0, dp(20), 0)
            setOnClickListener { onClick() }
        }
        attachPressFeedback(btn)

        val icon = ImageView(this).apply {
            setImageResource(R.drawable.ic_stop)
        }
        btn.addView(
            icon,
            LinearLayout.LayoutParams(dp(15), dp(15)).apply { marginEnd = dp(10) }
        )

        val label = TextView(this).apply {
            text = "Stop"
            setTextColor(Color.parseColor("#FCA5A5"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
        }
        btn.addView(label)
        return btn
    }

    private fun attachPressFeedback(view: View) {
        view.setOnTouchListener { v, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    v.animate().scaleX(0.97f).scaleY(0.97f).setDuration(90).start()
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    v.animate().scaleX(1f).scaleY(1f).setDuration(120).start()
                }
            }
            false
        }
    }

    private fun refreshSourceChips() {
        val activeBg = roundedSurface("#1B1B24", "#80FB923C", 12, 1)
        val idleBg = roundedSurface("#00000000", "#00000000", 12, 0)

        if (!useMicMode) {
            systemChip.background = activeBg
            systemLabel.setTextColor(Color.parseColor("#FAFAFA"))
            systemChip.alpha = 1f

            micChip.background = idleBg
            micLabel.setTextColor(Color.parseColor("#8E8E98"))
            micChip.alpha = 0.72f
        } else {
            micChip.background = activeBg
            micLabel.setTextColor(Color.parseColor("#FAFAFA"))
            micChip.alpha = 1f

            systemChip.background = idleBg
            systemLabel.setTextColor(Color.parseColor("#8E8E98"))
            systemChip.alpha = 0.72f
        }
    }

    private fun refreshStopState(active: Boolean) {
        stopButton.background = if (active) {
            roundedSurface("#1B1215", "#66EF4444", 16, 1)
        } else {
            roundedSurface("#111116", "#23232C", 16, 1)
        }
        stopButton.alpha = if (active) 1f else 0.55f
    }

    private fun setStatus(text: String, hexColor: String) {
        statusView.text = text
        statusView.setTextColor(Color.parseColor(hexColor))
    }

    private fun checkForUpdatesQuietly() {
        ioExecutor.execute {
            val info = AppUpdater.checkLatestRelease() ?: return@execute
            runOnUiThread {
                availableUpdate = info
                updateLabel.text = "Update v${info.latestVersion}"
                updateBar.visibility = View.VISIBLE
            }
        }
    }

    private fun triggerInAppUpdate() {
        val info = availableUpdate ?: return
        if (isUpdating) return
        isUpdating = true
        updateLabel.text = "Downloading..."

        ioExecutor.execute {
            try {
                val installIntent = AppUpdater.downloadAndInstall(this, info)
                runOnUiThread {
                    isUpdating = false
                    updateLabel.text = "Update v${info.latestVersion}"
                    startActivity(installIntent)
                }
            } catch (_: Exception) {
                runOnUiThread {
                    isUpdating = false
                    updateLabel.text = "Retry v${info.latestVersion}"
                }
            }
        }
    }

    private fun ensurePermissionsAndScan() {
        val needed = mutableListOf(
            Manifest.permission.CAMERA,
            Manifest.permission.RECORD_AUDIO
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            needed.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        val missing = needed.filter {
            ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isEmpty()) {
            launchQrScanner()
        } else {
            requestPermissionsLauncher.launch(missing.toTypedArray())
        }
    }

    private fun launchQrScanner() {
        qrLauncher.launch(Intent(this, QrScannerActivity::class.java))
    }

    private fun beginStreaming(config: PairingConfig) {
        val chLabel = if (config.channels == 1) "Mono" else "Stereo"
        endpointView.text = "${config.ip}:${config.port} · ${config.sampleRate / 1000} kHz · $chLabel"
        endpointView.visibility = View.VISIBLE

        if (useMicMode) {
            startBridgeService(config, useMic = true, projCode = Activity.RESULT_CANCELED, projData = null)
        } else {
            val mpm = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
            projectionLauncher.launch(mpm.createScreenCaptureIntent())
        }
    }

    private fun startBridgeService(
        config: PairingConfig,
        useMic: Boolean,
        projCode: Int,
        projData: Intent?
    ) {
        val intent = Intent(this, AudioBridgeService::class.java).apply {
            action = AudioBridgeService.ACTION_START
            putExtra(AudioBridgeService.EXTRA_CONFIG, config)
            putExtra(AudioBridgeService.EXTRA_USE_MIC, useMic)
            putExtra(AudioBridgeService.EXTRA_PROJECTION_RESULT_CODE, projCode)
            if (projData != null) {
                putExtra(AudioBridgeService.EXTRA_PROJECTION_DATA, projData)
            }
        }
        ContextCompat.startForegroundService(this, intent)
        val mode = if (useMic) "Mic" else "System"
        setStatus("Streaming · $mode", "#4ADE80")
        refreshStopState(true)
    }

    private fun stopBridgeService() {
        startService(Intent(this, AudioBridgeService::class.java).apply {
            action = AudioBridgeService.ACTION_STOP
        })
        setStatus("Ready", "#A1A1AA")
        refreshStopState(false)
    }
}
