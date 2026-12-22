package local.rustifyaudio.android

import org.json.JSONObject
import java.io.Serializable

/**
 * Decoded QR pairing payload:
 * {"ip":"192.168.1.42","port":48720,"token":"Ab12Cd34Ef56","sr":48000,"ch":2}
 */
data class PairingConfig(
    val ip: String,
    val port: Int,
    val token: String,
    val sampleRate: Int,
    val channels: Int
) : Serializable {
    companion object {
        fun fromQrJson(raw: String): PairingConfig? {
            return try {
                val obj = JSONObject(raw)
                val ip = obj.getString("ip").trim()
                val port = obj.getInt("port")
                val token = obj.getString("token")
                val sr = obj.optInt("sr", 48000)
                val ch = obj.optInt("ch", 2).coerceIn(1, 2)
                if (ip.isEmpty() || port !in 1..65535 || token.isEmpty() || sr != 48000) {
                    null
                } else {
                    PairingConfig(ip, port, token, sr, ch)
                }
            } catch (_: Exception) {
                null
            }
        }
    }
}

/**
 * Zero-allocation binary packet framer matching `desktop/src-tauri/src/protocol.rs` byte-for-byte.
 *
 * Fixed 20-byte big-endian header:
 *  [0..4]   "RFA1" magic bytes
 *  [4..8]   token_hash (FNV-1a 32-bit of session token UTF-8 bytes)
 *  [8..12]  seq (monotonic u32)
 *  [12..16] timestamp_us (wrapping monotonic u32 microseconds)
 *  [16]     channels (1 = Mono, 2 = Stereo)
 *  [17]     flags (bit 0: 0 = System Playback, 1 = Microphone)
 *  [18..20] payload_len (PCM payload byte count)
 */
object PacketBuilder {
    const val HEADER_SIZE = 20
    const val FLAG_SYSTEM_PLAYBACK: Byte = 0
    const val FLAG_MICROPHONE: Byte = 1

    private val MAGIC = byteArrayOf(0x52, 0x46, 0x41, 0x31) // "RFA1"

    fun fnv1a32(token: String): Int {
        var hash = 0x811c9dc5.toInt()
        for (b in token.toByteArray(Charsets.UTF_8)) {
            hash = hash xor (b.toInt() and 0xFF)
            hash *= 0x01000193
        }
        return hash
    }

    fun writeHeader(
        packetBuf: ByteArray,
        tokenHash: Int,
        seq: Int,
        timestampUs: Int,
        channels: Int,
        flags: Byte,
        payloadBytes: Int
    ) {
        packetBuf[0] = MAGIC[0]
        packetBuf[1] = MAGIC[1]
        packetBuf[2] = MAGIC[2]
        packetBuf[3] = MAGIC[3]

        writeIntBE(packetBuf, 4, tokenHash)
        writeIntBE(packetBuf, 8, seq)
        writeIntBE(packetBuf, 12, timestampUs)

        packetBuf[16] = channels.toByte()
        packetBuf[17] = flags
        packetBuf[18] = ((payloadBytes ushr 8) and 0xFF).toByte()
        packetBuf[19] = (payloadBytes and 0xFF).toByte()
    }

    private fun writeIntBE(buf: ByteArray, offset: Int, value: Int) {
        buf[offset] = ((value ushr 24) and 0xFF).toByte()
        buf[offset + 1] = ((value ushr 16) and 0xFF).toByte()
        buf[offset + 2] = ((value ushr 8) and 0xFF).toByte()
        buf[offset + 3] = (value and 0xFF).toByte()
    }
}
