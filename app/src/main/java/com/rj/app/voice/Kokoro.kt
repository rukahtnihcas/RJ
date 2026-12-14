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
import com.rj.core.SpeechText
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
                    // This model is designed to be driven by its own pronunciation dictionaries
                    // (British first, American as a fallback for words the British one lacks).
                    lexicon = listOf("lexicon-gb-en.txt", "lexicon-us-en.txt").joinToString(",") { File(modelDir, it).absolutePath },
                ),
                numThreads = 4,
                provider = "cpu",
            ),
        )
        return OfflineTts(assetManager = null, config = config).also { tts = it }
    }

    fun warmUp() { load() }

    /**
     * Render text to 24 kHz float PCM. Blocking; one at a time.
     *
     * The text is cut into short pieces (Kokoro silently drops anything past its per-sentence limit), and
     * each piece goes through the espeak-based phonemizer, which can pronounce any word: names, places,
     * numbers. The model's own dictionary is only a backup, because it skips words it doesn't contain.
     * A piece that still comes out silent throws, so the caller uses another voice instead of a gap.
     */
    @Synchronized
    fun synthesize(text: String, voice: KokoroVoice, speed: Float): Pcm {
        val engine = load()
        val pieces = SpeechText.chunks(text, max = 180).ifEmpty { listOf(text) }
        val rendered = pieces.map { renderPiece(engine, it, voice, speed) }
        val rate = rendered.first().sampleRate
        val gap = FloatArray((rate * 0.12).toInt()) // a short breath between pieces
        val total = rendered.sumOf { it.samples.size } + gap.size * (rendered.size - 1)
        val out = FloatArray(total)
        var pos = 0
        rendered.forEachIndexed { i, pcm ->
            if (i > 0) pos += gap.size
            pcm.samples.copyInto(out, pos)
            pos += pcm.samples.size
        }
        return Pcm(out, rate)
    }

    private fun renderPiece(engine: OfflineTts, piece: String, voice: KokoroVoice, speed: Float): Pcm {
        val viaPhonemizer = runCatching {
            val phonemes = piperPhonemizeText(piece, voice.espeakVoice) ?: error("Couldn't phonemize the text")
            val sentences = try { Array(phonemes.numSentences) { phonemes.getPhonemes(it) } } finally { phonemes.close() }
            engine.generateWithConfig(piece, GenerationConfig(sid = voice.sid, speed = speed, phonemeCodepoints = sentences))
                .let { Pcm(it.samples, it.sampleRate) }
        }.getOrNull()
        if (viaPhonemizer != null && audible(viaPhonemizer, piece)) return viaPhonemizer
        val viaLexicon = runCatching {
            engine.generateWithConfig(piece, GenerationConfig(sid = voice.sid, speed = speed)).let { Pcm(it.samples, it.sampleRate) }
        }.getOrNull()
        if (viaLexicon != null && audible(viaLexicon, piece)) return viaLexicon
        error("The natural voice produced no sound for this line")
    }

    @Synchronized
    fun release() { tts?.release(); tts = null }

    /** Long enough for the text, and actually contains sound (not a block of near-silence). */
    private fun audible(pcm: Pcm, text: String): Boolean {
        if (pcm.sampleRate <= 0) return false
        val seconds = pcm.samples.size.toDouble() / pcm.sampleRate
        val minSeconds = maxOf(0.25, text.count { it.isLetterOrDigit() } * 0.025)
        val peak = pcm.samples.maxOfOrNull { kotlin.math.abs(it) } ?: 0f
        return seconds >= minSeconds && peak >= 0.02f
    }

    class Pcm(val samples: FloatArray, val sampleRate: Int)

    companion object {
        const val MODEL_NAME = "kokoro-int8-multi-lang-v1_0"
        const val MODEL_URL = "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/$MODEL_NAME.tar.bz2"
        val REQUIRED = setOf("model.int8.onnx", "voices.bin", "tokens.txt", "lexicon-gb-en.txt", "lexicon-us-en.txt")

        /**
         * Play PCM through the given audio attributes; suspends until it has finished. Streams in chunks
         * (no size limits) and fails loudly if the audio system rejects the data, so the caller can fall
         * back to another voice instead of playing silence.
         */
        suspend fun play(pcm: Pcm, attributes: android.media.AudioAttributes, volume: Float = 1f) = withContext(Dispatchers.IO) {
            if (pcm.samples.isEmpty()) error("no audio to play")
            val format = AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_FLOAT)
                .setSampleRate(pcm.sampleRate).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build()
            val minBuf = AudioTrack.getMinBufferSize(pcm.sampleRate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_FLOAT)
            val track = AudioTrack.Builder()
                .setAudioAttributes(attributes)
                .setAudioFormat(format)
                .setTransferMode(AudioTrack.MODE_STREAM)
                .setBufferSizeInBytes(maxOf(minBuf, pcm.sampleRate * 4 / 2) * 2)
                .build()
            check(track.state == AudioTrack.STATE_INITIALIZED) { "audio output unavailable" }
            try {
                track.setVolume(volume)
                track.play()
                var offset = 0
                val chunk = pcm.sampleRate / 4
                while (isActive && offset < pcm.samples.size) {
                    val n = track.write(pcm.samples, offset, minOf(chunk, pcm.samples.size - offset), AudioTrack.WRITE_BLOCKING)
                    check(n >= 0) { "audio write failed ($n)" }
                    offset += n
                }
                // Let the tail of the buffer finish playing.
                val endMs = System.currentTimeMillis() + 2_000
                while (isActive && track.playbackHeadPosition < pcm.samples.size && System.currentTimeMillis() < endMs) delay(30)
            } finally {
                runCatching { track.stop() }
                track.release()
            }
        }
    }
}
