package com.rj.core

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import java.net.URLDecoder
import java.time.Duration
import java.time.LocalDate

/**
 * Remembers what the show has already said, across drives, so trivia, facts, quiz questions and
 * deep-dive topics are never repeated. The app persists it; tests use [InMemorySeen].
 */
interface SeenStore {
    fun seen(key: String): Boolean
    fun mark(key: String)
    /** Most recent keys with the given prefix, newest last (e.g. topics already covered). */
    fun recent(prefix: String, limit: Int): List<String>
}

class InMemorySeen : SeenStore {
    private val keys = LinkedHashSet<String>()
    override fun seen(key: String) = key in keys
    override fun mark(key: String) { keys.remove(key); keys += key }
    override fun recent(prefix: String, limit: Int) = keys.filter { it.startsWith(prefix) }.takeLast(limit)
}

/** A piece of fresh, real material for a trivia or fact moment. */
data class TriviaItem(val key: String, val title: String, val text: String, val source: String)

/**
 * Free, key-less sources of fresh material: Wikipedia articles near where you are, Wikipedia's
 * "On this day", and Open Trivia DB questions. Everything is checked against [SeenStore].
 */
class KnowledgeClient(
    private val client: OkHttpClient = OkHttpClient.Builder().callTimeout(Duration.ofSeconds(12)).build(),
    private val wikiBase: String = "https://en.wikipedia.org",
    private val openTdbBase: String = "https://opentdb.com",
) {
    private val mapper = ObjectMapper()

    private fun json(url: String): JsonNode? = runCatching {
        client.newCall(Request.Builder().url(url).header("User-Agent", TrafficClient.USER_AGENT).build()).execute().use { r ->
            if (!r.isSuccessful) null else mapper.readTree(r.body!!.string())
        }
    }.getOrNull()

    /** Wikipedia articles within ~10 km, nearest first. */
    fun nearbyTitles(lat: Double, lon: Double, radiusM: Int = 10_000): List<String> {
        val url = "$wikiBase/w/api.php".toHttpUrl().newBuilder()
            .addQueryParameter("action", "query").addQueryParameter("list", "geosearch")
            .addQueryParameter("gscoord", "$lat|$lon").addQueryParameter("gsradius", radiusM.toString())
            .addQueryParameter("gslimit", "30").addQueryParameter("format", "json")
            .build().toString()
        return json(url)?.path("query")?.path("geosearch")?.mapNotNull { it.path("title").asText(null) }.orEmpty()
    }

    /** Plain-text summary of an article (a few sentences). */
    fun summary(title: String): String? {
        val url = "$wikiBase/api/rest_v1/page/summary/".toHttpUrl().newBuilder().addPathSegment(title.replace(' ', '_')).build().toString()
        val j = json(url) ?: return null
        if (j.path("type").asText("") == "disambiguation") return null
        return j.path("extract").asText("").trim().ifEmpty { null }
    }

    /** A fresh fact about somewhere near here: the nearest interesting article not used before. */
    fun nearbyTrivia(lat: Double, lon: Double, seen: SeenStore): TriviaItem? {
        val boring = Regex("(?i)railway station|bus (stop|station)|school|college|hospital|constituency|ward|metro station|post office|^list of")
        for (title in nearbyTitles(lat, lon).filterNot { boring.containsMatchIn(it) }) {
            val key = "trivia:wiki:${title.lowercase()}"
            if (seen.seen(key)) continue
            val text = summary(title)?.takeIf { it.length > 120 } ?: continue
            return TriviaItem(key, title, text.take(900), "Wikipedia, near you")
        }
        return null
    }

    /** "On this day" events, as fresh facts (one per call). */
    fun onThisDay(date: LocalDate, seen: SeenStore): TriviaItem? {
        val j = json("$wikiBase/api/rest_v1/feed/onthisday/selected/%02d/%02d".format(date.monthValue, date.dayOfMonth)) ?: return null
        return parseOnThisDay(j, date).firstOrNull { !seen.seen(it.key) }
    }

    /** Topic background for a deep dive: the best-matching article's summary. */
    fun background(query: String): String? {
        val url = "$wikiBase/w/api.php".toHttpUrl().newBuilder()
            .addQueryParameter("action", "query").addQueryParameter("list", "search")
            .addQueryParameter("srsearch", query).addQueryParameter("srlimit", "2").addQueryParameter("format", "json")
            .build().toString()
        val titles = json(url)?.path("query")?.path("search")?.mapNotNull { it.path("title").asText(null) }.orEmpty()
        return titles.mapNotNull { summary(it) }.joinToString("\n\n").ifEmpty { null }?.take(2_500)
    }

    /** Fresh multiple-choice questions (cached by the app for offline drives). */
    fun quizQuestions(amount: Int = 20, seen: SeenStore): List<QuizQuestion> {
        val j = json("$openTdbBase/api.php?amount=$amount&type=multiple&encode=url3986") ?: return emptyList()
        return parseOpenTdb(j).filter { !seen.seen(quizKey(it)) }
    }

    companion object {
        fun quizKey(q: QuizQuestion) = "quiz:" + QuizJudge.normalize(q.question).take(80)

        fun parseOnThisDay(j: JsonNode, date: LocalDate): List<TriviaItem> = j.path("selected").mapNotNull { e ->
            val year = e.path("year").asInt(0)
            val text = e.path("text").asText("").trim().ifEmpty { return@mapNotNull null }
            val ago = date.year - year
            TriviaItem(
                key = "trivia:otd:${date.monthValue}-${date.dayOfMonth}:$year",
                title = "On this day in $year",
                text = "On this day in $year${if (ago > 0) ", $ago years ago" else ""}: $text",
                source = "Wikipedia, on this day",
            )
        }

        private fun dec(s: String) = URLDecoder.decode(s, Charsets.UTF_8)

        fun parseOpenTdb(j: JsonNode): List<QuizQuestion> = j.path("results").mapNotNull { r ->
            val q = dec(r.path("question").asText("")).ifBlank { return@mapNotNull null }
            val right = dec(r.path("correct_answer").asText(""))
            val wrong = r.path("incorrect_answers").map { dec(it.asText()) }
            // Keep it answerable by voice: skip "Which of these..." with long or numeric-code choices.
            if ((wrong + right).any { it.length > 40 }) return@mapNotNull null
            QuizQuestion(
                question = q,
                choices = (wrong.take(2) + right).shuffled(),
                answer = right,
                fact = "Category: ${dec(r.path("category").asText("general knowledge"))}.",
            )
        }
    }
}
