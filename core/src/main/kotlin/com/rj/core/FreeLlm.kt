package com.rj.core

import com.fasterxml.jackson.databind.ObjectMapper
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.time.Duration

/** A free cloud LLM endpoint that speaks the common OpenAI-style "chat completions" protocol. */
data class FreeProvider(
    val name: String,
    val baseUrl: String,
    val model: String,
    /** Blank for key-less services. */
    val apiKey: String = "",
) {
    companion object {
        /** Well-known free tiers (limits change; see README). All can be edited in Settings. */
        val PRESETS = listOf(
            FreeProvider("Groq", "https://api.groq.com/openai/v1", "openai/gpt-oss-120b"),
            FreeProvider("Google Gemini", "https://generativelanguage.googleapis.com/v1beta/openai", "gemini-flash-latest"),
            FreeProvider("OpenRouter (free models)", "https://openrouter.ai/api/v1", "meta-llama/llama-3.3-70b-instruct:free"),
            FreeProvider("Cerebras", "https://api.cerebras.ai/v1", "llama-3.3-70b"),
            FreeProvider("Pollinations (no key)", "https://text.pollinations.ai/openai", "openai"),
        )
    }
}

/** Thrown when a provider is rate-limited or out of free quota, so the next one is tried. */
class QuotaExceeded(message: String) : RuntimeException(message)

class OpenAiCompatLlm(
    val provider: FreeProvider,
    private val client: OkHttpClient = OkHttpClient.Builder().callTimeout(Duration.ofSeconds(60)).build(),
    private val maxTokens: Int = 1_400,
) : LocalLlm {
    private val mapper = ObjectMapper()

    override fun generate(system: String, prompt: String): String {
        val body = mapper.writeValueAsString(mapOf(
            "model" to provider.model,
            "messages" to listOf(mapOf("role" to "system", "content" to system), mapOf("role" to "user", "content" to prompt)),
            "temperature" to 0.8,
            "max_tokens" to maxTokens,
        ))
        val req = Request.Builder().url(provider.baseUrl.trimEnd('/') + "/chat/completions")
            .apply { if (provider.apiKey.isNotBlank()) header("Authorization", "Bearer ${provider.apiKey}") }
            .header("User-Agent", TrafficClient.USER_AGENT)
            .post(body.toRequestBody("application/json".toMediaType()))
            .build()
        client.newCall(req).execute().use { r ->
            val text = r.body?.string().orEmpty()
            if (r.code == 429 || r.code == 402) throw QuotaExceeded("${provider.name}: limit reached (${r.code})")
            if (!r.isSuccessful) error("${provider.name} HTTP ${r.code}: ${text.take(200)}")
            return parseReply(text)
        }
    }

    companion object {
        fun parseReply(json: String): String {
            val msg = ObjectMapper().readTree(json).path("choices").path(0).path("message")
            // Some reasoning models put their answer in "content" and their thinking elsewhere; take the answer.
            return msg.path("content").asText("").ifBlank { error("empty reply") }
        }
    }
}

/**
 * Spreads requests over several free providers: when one hits its daily/minute limit it rests for a while
 * and the next one takes over, so a single driver effectively never runs out.
 */
class RotatingLlm(
    private val llms: List<LocalLlm>,
    private val cooldownMs: Long = 15 * 60_000,
    private val now: () -> Long = System::currentTimeMillis,
) : LocalLlm {
    private val restingUntil = LongArray(llms.size)
    private var next = 0

    val size get() = llms.size

    @Synchronized
    override fun generate(system: String, prompt: String): String {
        var lastError: Throwable? = null
        repeat(llms.size) { attempt ->
            val i = (next + attempt) % llms.size
            if (now() < restingUntil[i]) return@repeat
            try {
                val reply = llms[i].generate(system, prompt)
                next = i // stick with the one that works
                return reply
            } catch (e: QuotaExceeded) {
                restingUntil[i] = now() + cooldownMs
                lastError = e
            } catch (e: Exception) {
                restingUntil[i] = now() + 60_000 // brief rest on other errors
                lastError = e
            }
        }
        throw lastError ?: QuotaExceeded("all free providers are resting")
    }
}
