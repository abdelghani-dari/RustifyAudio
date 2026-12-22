package local.rustifyaudio.android

import android.annotation.SuppressLint
import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioPlaybackCaptureConfiguration
import android.media.AudioRecord
import android.media.MediaRecorder
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.IBinder
import android.os.Process
import android.os.SystemClock
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Low-latency Android foreground service streaming 5 ms chunks of 48 kHz 16-bit PCM over UDP.
 * Supports both Android 10+ AudioPlaybackCapture (system audio) and low-latency AudioRecord (mic).
 */
class AudioBridgeService : Service() {

    companion object {
        const val ACTION_START = "local.rustifyaudio.START"
        const val ACTION_STOP = "local.rustifyaudio.STOP"
        const val EXTRA_CONFIG = "extra_config"
        const val EXTRA_USE_MIC = "extra_use_mic"
        const val EXTRA_PROJECTION_RESULT_CODE = "extra_proj_code"
        const val EXTRA_PROJECTION_DATA = "extra_proj_data"

        private const val CHANNEL_ID = "rustify_audio_bridge"
        private const val NOTIFICATION_ID = 48720

        @Volatile
        var isStreaming: Boolean = false
            private set
    }

    private val running = AtomicBoolean(false)
    private var workerThread: Thread? = null
    private var mediaProjection: MediaProjection? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopPipeline()
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_START -> {
                @Suppress("DEPRECATION")
                val config = intent.getSerializableExtra(EXTRA_CONFIG) as? PairingConfig
                if (config == null) {
                    stopSelf()
                    return START_NOT_STICKY
                }
                val useMic = intent.getBooleanExtra(EXTRA_USE_MIC, false)
                val projCode = intent.getIntExtra(EXTRA_PROJECTION_RESULT_CODE, Activity.RESULT_CANCELED)
                @Suppress("DEPRECATION")
                val projData = intent.getParcelableExtra<Intent>(EXTRA_PROJECTION_DATA)

                startForegroundCompat(config, useMic)
                stopPipeline()
                startPipeline(config, useMic, projCode, projData)
            }
        }
        return START_NOT_STICKY
    }

    private fun startForegroundCompat(config: PairingConfig, useMic: Boolean) {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channel = NotificationChannel(
            CHANNEL_ID,
            "rustifyAudio Stream",
            NotificationManager.IMPORTANCE_LOW
        )
        nm.createNotificationChannel(channel)

        val modeLabel = if (useMic) "Microphone" else "System Playback"
        val notification = Notification.Builder(this, CHANNEL_ID)
            .setContentTitle("rustifyAudio Streaming")
            .setContentText("$modeLabel -> ${config.ip}:${config.port}")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setOngoing(true)
            .build()

        val fgsType = if (useMic) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        } else {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, fgsType)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    @SuppressLint("MissingPermission")
    private fun startPipeline(
        config: PairingConfig,
        useMic: Boolean,
        projCode: Int,
        projData: Intent?
    ) {
        val channelMask = if (config.channels == 1) {
            AudioFormat.CHANNEL_IN_MONO
        } else {
            AudioFormat.CHANNEL_IN_STEREO
        }

        val audioFormat = AudioFormat.Builder()
            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
            .setSampleRate(config.sampleRate)
            .setChannelMask(channelMask)
            .build()

        // 5 ms PCM frame = 240 frames * channels * 2 bytes (480 B mono / 960 B stereo).
        // Fits well inside a single 1472-byte Wi-Fi UDP MTU with zero IP fragmentation.
        val framesPerPacket = config.sampleRate / 200
        val pcmChunkBytes = framesPerPacket * config.channels * 2
        val minBuf = AudioRecord.getMinBufferSize(
            config.sampleRate,
            channelMask,
            AudioFormat.ENCODING_PCM_16BIT
        )
        val recordBufferBytes = maxOf(minBuf, pcmChunkBytes * 4)

        val audioRecord: AudioRecord = if (useMic) {
            AudioRecord.Builder()
                .setAudioSource(MediaRecorder.AudioSource.MIC)
                .setAudioFormat(audioFormat)
                .setBufferSizeInBytes(recordBufferBytes)
                .build()
        } else {
            val mpm = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
            val projection = mpm.getMediaProjection(projCode, projData!!)
            mediaProjection = projection

            val captureConfig = AudioPlaybackCaptureConfiguration.Builder(projection)
                .addMatchingUsage(AudioAttributes.USAGE_MEDIA)
                .addMatchingUsage(AudioAttributes.USAGE_GAME)
                .addMatchingUsage(AudioAttributes.USAGE_UNKNOWN)
                .build()

            AudioRecord.Builder()
                .setAudioFormat(audioFormat)
                .setBufferSizeInBytes(recordBufferBytes)
                .setAudioPlaybackCaptureConfig(captureConfig)
                .build()
        }

        running.set(true)
        isStreaming = true

        workerThread = Thread({
            Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)

            val tokenHash = PacketBuilder.fnv1a32(config.token)
            val sourceFlag = if (useMic) {
                PacketBuilder.FLAG_MICROPHONE
            } else {
                PacketBuilder.FLAG_SYSTEM_PLAYBACK
            }

            // Single pre-allocated packet buffer: zero allocations inside the 5 ms send loop.
            val packetBuf = ByteArray(PacketBuilder.HEADER_SIZE + pcmChunkBytes)
            val targetAddr = InetAddress.getByName(config.ip)
            val datagram = DatagramPacket(packetBuf, packetBuf.size, targetAddr, config.port)
            val socket = DatagramSocket().apply {
                trafficClass = 0xB8 // DSCP EF (Expedited Forwarding) for Wi-Fi WMM Voice queue
            }

            var seq = 0
            try {
                audioRecord.startRecording()
                while (running.get()) {
                    val bytesRead = audioRecord.read(
                        packetBuf,
                        PacketBuilder.HEADER_SIZE,
                        pcmChunkBytes,
                        AudioRecord.READ_BLOCKING
                    )
                    if (bytesRead <= 0) continue

                    val tsUs = (SystemClock.elapsedRealtimeNanos() / 1000L).toInt()
                    PacketBuilder.writeHeader(
                        packetBuf = packetBuf,
                        tokenHash = tokenHash,
                        seq = seq++,
                        timestampUs = tsUs,
                        channels = config.channels,
                        flags = sourceFlag,
                        payloadBytes = bytesRead
                    )
                    datagram.length = PacketBuilder.HEADER_SIZE + bytesRead
                    socket.send(datagram)
                }
            } catch (_: Exception) {
                // Socket or capture stopped cleanly on teardown.
            } finally {
                isStreaming = false
                try {
                    audioRecord.stop()
                } catch (_: Exception) {
                }
                audioRecord.release()
                socket.close()
            }
        }, "rustify-udp-tx").apply { start() }
    }

    private fun stopPipeline() {
        running.set(false)
        isStreaming = false
        workerThread?.join(300)
        workerThread = null
        mediaProjection?.stop()
        mediaProjection = null
    }

    override fun onDestroy() {
        stopPipeline()
        super.onDestroy()
    }
}
