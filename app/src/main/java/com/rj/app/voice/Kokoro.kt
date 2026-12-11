package com.rj.app.voice

import android.content.Context
import android.media.AudioFormat
import android.media.AudioTrack
import com.github.csukuangfj.piper.phonemize.piperPhonemizeInitialize
import com.github.csukuangfj.piper.phonemize.piperPhonemizeText
import com.k2fsa.sherpa.onnx.GenerationConfig
import com.k2fsa.sherpa.onnx.OfflineTts
import com.k2fsa.sherpa.onnx.OfflineTtsConfig
import com.k2fsa.sherpa.onnx.OfflineTtsKokoroModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream
import org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream
import java.io.BufferedInputStream
import java.io.File
import java.time.Duration

/** Kokoro voices worth offering: deep British men first (the default host), then the rest. */
enum class KokoroVoice(val label: String, val sid: Int, val espeakVoice: String) {
    GEORGE("George (British, deep)", 26, "en-gb"),
    LEWIS("Lewis (British, deep)", 27, "en-gb"),
    DANIEL("Daniel (British)", 24, "en-gb"),
    FABLE("Fable (British)", 25, "en-gb"),
    EMMA("Emma (British)", 21, "en-gb"),
    ALICE("Alice (British)", 20, "en-gb"),
    ISABELLA("Isabella (British)", 22, "en-gb"),
    LILY("Lily (British)", 23, "en-gb"),
    MICHAEL("Michael (American)", 16, "en-us"),
    ONYX("Onyx (American, deep)", 17, "en-us"),
    HEART("Heart (American)", 3, "en-us"),
    BELLA("Bella (American)", 2, "en-us"),
}

/**
 * The Kokoro-82M neural voice (Apache 2.0) running entirely on the phone through sherpa-onnx: natural
 * speech, no account, no limits, no internet once the model is downloaded (132 MB, one time).
 */
class KokoroEngine(private val context: Context) {
    private val dir = File(context.filesDir, "kokoro")
    private val modelDir = File(dir, MODEL_NAME)
    private var tts: OfflineTts? = null
    private var phonemizerReady = false

    val installed: Boolean get() = REQUIRED.all { File(modelDir, it).length() > 0 }

    @Volatile var downloadProgress: String? = null
        private set

    /** Download and unpack the model (only the three files we need). Blocking; run on IO. */
    fun install(onProgress: (String) -> Unit = {}) {
        if (installed) return
        dir.mkdirs()
        val http = OkHttpClient.Builder().callTimeout(Duration.ofMinutes(30)).build()
        fun report(msg: String) { downloadProgress = msg; onProgress(msg) }
        report("Downloading the natural voice (132 MB)…")
        http.newCall(Request.Builder().url(MODEL_URL).build()).execute().use { r ->
            check(r.isSuccessful) { "Download failed (HTTP ${r.code})" }
            val total = r.body!!.contentLength()
            var read = 0L
            var lastPct = -1
            val counting = object : java.io.FilterInputStream(r.body!!.byteStream()) {
                override fun read(b: ByteArray, off: Int, len: Int): Int = super.read(b, off, len).also { n ->
                    if (n > 0) {
                        read += n
                        val pct = if (total > 0) (read * 100 / total).toInt() else -1
                        if (pct != lastPct && pct % 5 == 0) { lastPct = pct; report("Downloading the natural voice: $pct%") }
                    }
                }
            }
            TarArchiveInputStream(BZip2CompressorInputStream(BufferedInputStream(counting, 1 shl 16))).use { tar ->
                while (true) {
                    val e = tar.nextEntry ?: break
                    val name = e.name.substringAfterLast('/')
                    if (e.isDirectory || name !in REQUIRED) continue
                    modelDir.mkdirs()
                    val out = File(modelDir, "$name.part")
                    out.outputStream().use { tar.copyTo(it) }
                    out.renameTo(File(modelDir, name))
                }
            }
        }
        check(installed) { "The voice download was incomplete" }
        report("Natural voice ready")
    }

    fun delete() { release(); dir.deleteRecursively() }

    @Synchronized
    private fun load(): OfflineTts {
        tts?.let { return it }
        check(installed) { "Natural voice not downloaded yet" }
        if (!phonemizerReady) { piperPhonemizeInitialize(context); phonemizerReady = true }
        val config = OfflineTtsConfig(
            model = OfflineTtsModelConfig(
                kokoro = OfflineTtsKokoroModelConfig(
                    model = File(modelDir, "model.int8.onnx").absolutePath,
                    voices = File(modelDir, "voices.bin").absolutePath,
                    tokens = File(modelDir, "tokens.txt").absolutePath,
                ),
                numThreads = 4,
                provider = "cpu",
            ),
        )
        return OfflineTts(assetManager = null, config = config).also { tts = it }
    }

    fun warmUp() { load() }

    /** Render text to 24 kHz float PCM. Blocking; one at a time. */
    @Synchronized
    fun synthesize(text: String, voice: KokoroVoice, speed: Float): Pcm {
        val engine = load()
        val phonemes = piperPhonemizeText(text, voice.espeakVoice) ?: error("Couldn't phonemize the text")
        val sentences = try { Array(phonemes.numSentences) { phonemes.getPhonemes(it) } } finally { phonemes.close() }
        val audio = engine.generateWithConfig(text, GenerationConfig(sid = voice.sid, speed = speed, phonemeCodepoints = sentences))
        return Pcm(audio.samples, audio.sampleRate)
    }

    @Synchronized
    fun release() { tts?.release(); tts = null }

    class Pcm(val samples: FloatArray, val sampleRate: Int)

    companion object {
        const val MODEL_NAME = "kokoro-int8-multi-lang-v1_0"
        const val MODEL_URL = "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/$MODEL_NAME.tar.bz2"
        val REQUIRED = setOf("model.int8.onnx", "voices.bin", "tokens.txt")

        /** Play PCM through the given audio attributes; suspends until it has finished. */
        suspend fun play(pcm: Pcm, attributes: android.media.AudioAttributes, volume: Float = 1f) = withContext(Dispatchers.IO) {
            if (pcm.samples.isEmpty()) return@withContext
            val track = AudioTrack.Builder()
                .setAudioAttributes(attributes)
                .setAudioFormat(
                    AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_FLOAT)
                        .setSampleRate(pcm.sampleRate).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build()
                )
                .setTransferMode(AudioTrack.MODE_STATIC)
                .setBufferSizeInBytes(pcm.samples.size * 4)
                .build()
            try {
                track.write(pcm.samples, 0, pcm.samples.size, AudioTrack.WRITE_BLOCKING)
                track.setVolume(volume)
                track.play()
                val endMs = System.currentTimeMillis() + pcm.samples.size * 1000L / pcm.sampleRate + 1_500
                while (isActive && track.playbackHeadPosition < pcm.samples.size && System.currentTimeMillis() < endMs) delay(40)
            } finally {
                runCatching { track.stop() }
                track.release()
            }
        }
    }
}
