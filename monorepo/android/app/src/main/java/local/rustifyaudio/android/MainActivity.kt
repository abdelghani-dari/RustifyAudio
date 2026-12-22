package local.rustifyaudio.android

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat

/**
 * Minimalist dark Android sender UI: QR-only pairing, System Playback / Microphone toggle,
 * and immediate UDP stream start upon scan.
 */
class MainActivity : AppCompatActivity() {

    private var currentConfig: PairingConfig? = null
    private var useMicMode: Boolean = false

    private lateinit var statusView: TextView
    private lateinit var endpointView: TextView
    private lateinit var modeButton: Button
    private lateinit var stopButton: Button

    private val requestPermissionsLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { granted ->
        if (granted[Manifest.permission.CAMERA] == true) {
            launchQrScanner()
        } else {
            statusView.text = "Camera and audio permissions are required."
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
            statusView.text = "System audio capture permission cancelled."
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setBackgroundColor(Color.parseColor("#09090B"))
            setPadding(64, 128, 64, 64)
        }

        val title = TextView(this).apply {
            text = "rustifyAudio"
            setTextColor(Color.parseColor("#FAFAFA"))
            textSize = 22f
            typeface = Typeface.DEFAULT_BOLD
        }

        statusView = TextView(this).apply {
            text = "Idle · Scan desktop QR to link"
            setTextColor(Color.parseColor("#A1A1AA"))
            textSize = 14f
            setPadding(0, 24, 0, 8)
        }

        endpointView = TextView(this).apply {
            text = "No active desktop receiver"
            setTextColor(Color.parseColor("#FB923C"))
            textSize = 13f
            typeface = Typeface.MONOSPACE
            setPadding(0, 0, 0, 64)
        }

        val scanButton = Button(this).apply {
            text = "Scan Desktop QR & Stream"
            setBackgroundColor(Color.parseColor("#F97316"))
            setTextColor(Color.parseColor("#09090B"))
            isAllCaps = false
            setPadding(48, 36, 48, 36)
            setOnClickListener { ensurePermissionsAndScan() }
        }

        modeButton = Button(this).apply {
            text = "Source: System Playback"
            setBackgroundColor(Color.parseColor("#18181B"))
            setTextColor(Color.parseColor("#FAFAFA"))
            isAllCaps = false
            setPadding(48, 32, 48, 32)
            setOnClickListener {
                useMicMode = !useMicMode
                text = if (useMicMode) "Source: Microphone" else "Source: System Playback"
                // Restart active stream immediately if already paired.
                currentConfig?.takeIf { AudioBridgeService.isStreaming }?.let { beginStreaming(it) }
            }
        }

        stopButton = Button(this).apply {
            text = "Stop Stream"
            setBackgroundColor(Color.parseColor("#111114"))
            setTextColor(Color.parseColor("#FCA5A5"))
            isAllCaps = false
            setPadding(48, 32, 48, 32)
            setOnClickListener { stopBridgeService() }
        }

        val spacer = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { topMargin = 28 }

        root.addView(title)
        root.addView(statusView)
        root.addView(endpointView)
        root.addView(scanButton, spacer)
        root.addView(modeButton, spacer)
        root.addView(stopButton, spacer)
        setContentView(root)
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
        val mode = if (useMic) "Microphone" else "System Playback"
        statusView.text = "Streaming · $mode"
    }

    private fun stopBridgeService() {
        startService(Intent(this, AudioBridgeService::class.java).apply {
            action = AudioBridgeService.ACTION_STOP
        })
        statusView.text = "Stopped · Ready to scan"
    }
}
