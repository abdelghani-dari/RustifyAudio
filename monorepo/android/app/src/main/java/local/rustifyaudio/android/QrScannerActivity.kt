package local.rustifyaudio.android

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import com.google.zxing.BarcodeFormat
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Ultra-lightweight CameraX + ZXing QR scanner returning a validated PairingConfig immediately.
 */
class QrScannerActivity : AppCompatActivity() {

    companion object {
        const val EXTRA_PAIRING_CONFIG = "extra_pairing_config"
    }

    private val analyzerExecutor = Executors.newSingleThreadExecutor()
    private val handled = AtomicBoolean(false)
    private val qrReader = QRCodeReader()
    private val decodeHints = mapOf(
        DecodeHintType.POSSIBLE_FORMATS to listOf(BarcodeFormat.QR_CODE),
        DecodeHintType.TRY_HARDER to true
    )

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#0B0E14"))
        }
        val previewView = PreviewView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }
        val prompt = TextView(this).apply {
            text = "Point at the rustifyAudio desktop QR code"
            setTextColor(Color.parseColor("#ECEFF4"))
            textSize = 14f
            setBackgroundColor(Color.parseColor("#CC0B0E14"))
            setPadding(40, 24, 40, 24)
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
            ).apply {
                bottomMargin = 96
            }
        }

        root.addView(previewView)
        root.addView(prompt)
        setContentView(root)

        startCamera(previewView)
    }

    private fun startCamera(previewView: PreviewView) {
        val providerFuture = ProcessCameraProvider.getInstance(this)
        providerFuture.addListener({
            val provider = providerFuture.get()
            val preview = Preview.Builder().build().also {
                it.surfaceProvider = previewView.surfaceProvider
            }

            val analysis = ImageAnalysis.Builder()
                .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                .build()
                .also {
                    it.setAnalyzer(analyzerExecutor, ::analyzeFrame)
                }

            provider.unbindAll()
            provider.bindToLifecycle(
                this,
                CameraSelector.DEFAULT_BACK_CAMERA,
                preview,
                analysis
            )
        }, ContextCompat.getMainExecutor(this))
    }

    private fun analyzeFrame(image: ImageProxy) {
        if (handled.get()) {
            image.close()
            return
        }
        try {
            val plane = image.planes[0]
            val buffer = plane.buffer
            val yBytes = ByteArray(buffer.remaining())
            buffer.get(yBytes)

            val source = PlanarYUVLuminanceSource(
                yBytes,
                plane.rowStride,
                image.height,
                0,
                0,
                image.width,
                image.height,
                false
            )
            val bitmap = BinaryBitmap(HybridBinarizer(source))
            val text = qrReader.decode(bitmap, decodeHints).text
            val config = PairingConfig.fromQrJson(text)

            if (config != null && handled.compareAndSet(false, true)) {
                runOnUiThread {
                    val result = Intent().putExtra(EXTRA_PAIRING_CONFIG, config)
                    setResult(RESULT_OK, result)
                    finish()
                }
            }
        } catch (_: Exception) {
            // No QR detected in this frame; continue scanning seamlessly.
        } finally {
            qrReader.reset()
            image.close()
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        analyzerExecutor.shutdownNow()
    }
}
