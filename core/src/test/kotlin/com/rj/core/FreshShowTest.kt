package com.rj.core

import com.fasterxml.jackson.databind.ObjectMapper
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import java.time.Duration
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNotEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DrivingAnalyzerTest {
    @Test fun detectsHarshEventsFromGpsAndScoresSmoothness() {
        val d = DrivingAnalyzer()
        var t = 0L
        // Cruise at 50 km/h for a while: smooth.
        repeat(60) { d.onGps(t, 13.9, 90.0); t += 1000 }
        assertEquals(100, d.snapshot(t).score)
        // Brake from 50 to 25 km/h in 2 s (~3.5 m/s²).
        d.onGps(t, 13.9, 90.0); t += 2000; d.onGps(t, 6.9, 90.0); t += 1000
        // Accelerate hard: 7 -> 10 m/s in 1 s.
        d.onGps(t, 10.0, 90.0); t += 1000
        // Tight corner at speed: 45 degrees in 1 s at 10 m/s = 7.9 m/s² lateral.
        d.onGps(t, 10.0, 135.0); t += 1000
        val s = d.snapshot(t)
        assertEquals(1, s.harshBrakes)
        assertEquals(1, s.harshAccels)
        assertEquals(1, s.sharpTurns)
        assertTrue(s.score < 100)
        assertEquals(3, s.recent.size)
        assertTrue("sharp stops" in s.render() || "sharp stop" in s.render())
    }

    @Test fun accelerometerAndGyro() {
        val d = DrivingAnalyzer()
        d.onGps(0, 15.0, null); d.onGps(1000, 14.0, null)
        // Sustained 4.5 m/s² for half a second while slowing: a harsh brake.
        (0..5).forEach { d.onAccel(1000L + it * 100, 4.5) }
        // Phone spun around while moving.
        d.onGyro(2000, 4.0); d.onGyro(3000, 4.0) // debounced
        val s = d.snapshot(3000)
        assertEquals(1, s.harshBrakes)
        assertEquals(1, s.phoneHandled)
    }
}

class BulletinTest {
    @Test fun readsTopTenCleanly() {
        val items = (1..12).map { NewsItem("Story number $it - The Hindu", "The Hindu") } + NewsItem("LIVE: Election results | Live updates", null)
        assertEquals("Election results.", NewsBulletin.clean("LIVE: Election results | Live updates"))
        val section = NewsBulletin.section("world", items)
        assertEquals("Here are the top ten world headlines.", section[0])
        assertEquals("One. Story number 1.", section[1])
        assertEquals(11, section.size)
        val script = NewsBulletin.script(Bulletins(items, items, items.take(3), "Indian", "Pune"))
        assertEquals(11 + 11 + 4, script.size)
        assertTrue(script.any { it.speaker == Speaker.COHOST && "Indian" in it.text })
        assertTrue("Here are the top 3 Pune headlines." in script.map { it.text })
    }

    @Test fun deepDiveNeverRepeatsATopic() {
        val seen = InMemorySeen()
        val a = NewsItem("India and Japan sign semiconductor partnership in Tokyo", "X", scope = NewsScope.NATIONAL)
        val b = NewsItem("New semiconductor partnership between India and Japan explained", "Y", scope = NewsScope.WORLD)
        val c = NewsItem("Monsoon forecast raised for Maharashtra farmers", "Z", scope = NewsScope.NATIONAL)
        assertEquals(a, DeepDive.pickTopic(listOf(a, c), seen))
        seen.mark(DeepDive.seenKey(a))
        // Same subject, different wording: skipped.
        assertEquals(c, DeepDive.pickTopic(listOf(b, c), seen))
        seen.mark(DeepDive.seenKey(c))
        assertNull(DeepDive.pickTopic(listOf(a, b, c), seen))
        val cue = DeepDive.cue(a, "material", 4, listOf("earlier"))
        assertTrue(cue.notes.any { "part 5 of 5" in it } && cue.material == "material")
    }
}

class FreshnessTest {
    private val now = ZonedDateTime.of(2026, 12, 11, 9, 0, 0, 0, ZoneId.of("Asia/Kolkata"))
    private val ctx = ShowContext(now = now, profile = UserProfile(name = "Sam"), drive = null, online = false)

    @Test fun triviaAndFactsDontRepeatAcrossDrives() {
        val seen = InMemorySeen()
        val heard = mutableSetOf<String>()
        // Two separate "drives" (new brains) sharing the persistent store.
        repeat(2) {
            val b = OfflineBrain(random = Random(it), seen = seen).apply { startShow(Persona(), UserProfile(), emptyList(), emptyList()) }
            repeat(10) {
                val s = b.next(Cue(CueType.FACT), ctx).speech
                assertTrue(heard.add(s.substringAfter("? ").substringAfter(". ")), "repeated: $s")
            }
        }
    }

    @Test fun usesFreshMaterialWhenGiven() {
        val b = OfflineBrain(seen = InMemorySeen()).apply { startShow(Persona(), UserProfile(), emptyList(), emptyList()) }
        val s = b.next(Cue(CueType.TRIVIA, material = "Shaniwar Wada was built in 1732. It was the seat of the Peshwas. More text here."), ctx)
        assertTrue("1732" in s.speech, s.speech)
        val dive = b.next(Cue(CueType.DEEP_DIVE, listOf("topic: Big story", "part 1 of 2"),
            material = (1..12).joinToString(" ") { "This is a reasonably long sentence number $it about the story." }), ctx)
        assertTrue(dive.lines.size >= 3 && dive.lines.any { it.speaker == Speaker.COHOST })
    }

    @Test fun parsesWikipediaAndOpenTdb() {
        val otd = ObjectMapper().readTree("""{"selected":[{"text":"The first test match was played.","year":1877}]}""")
        val item = KnowledgeClient.parseOnThisDay(otd, LocalDate.of(2026, 3, 15)).single()
        assertTrue("149 years ago" in item.text && item.key == "trivia:otd:3-15:1877")
        val tdb = ObjectMapper().readTree("""{"results":[{"category":"Science%3A%20Computers","question":"What%20does%20CPU%20stand%20for%3F",
            "correct_answer":"Central%20Processing%20Unit","incorrect_answers":["Computer%20Personal%20Unit","Central%20Process%20Unifier","X"]}]}""")
        val q = KnowledgeClient.parseOpenTdb(tdb).single()
        assertEquals("What does CPU stand for?", q.question)
        assertEquals(3, q.choices.size)
        assertTrue(q.answer in q.choices)
    }

    @Test fun nearbyTriviaSkipsSeenAndBoringArticles() {
        val server = MockWebServer().apply { start() }
        val base = server.url("/").toString().trimEnd('/')
        server.enqueue(MockResponse().setBody("""{"query":{"geosearch":[{"title":"Pune railway station"},{"title":"Aga Khan Palace"},{"title":"Shaniwar Wada"}]}}"""))
        server.enqueue(MockResponse().setBody("""{"type":"standard","extract":"${"Shaniwar Wada is a historical fortification in Pune. ".repeat(4)}"}"""))
        val seen = InMemorySeen().apply { mark("trivia:wiki:aga khan palace") }
        val t = KnowledgeClient(wikiBase = base).nearbyTrivia(18.5, 73.8, seen)!!
        assertEquals("Shaniwar Wada", t.title)
        assertTrue(server.takeRequest().path!!.contains("geosearch"))
        assertTrue(server.takeRequest().path!!.endsWith("/page/summary/Shaniwar_Wada"))
        server.shutdown()
    }
}

class FreeLlmTest {
    @Test fun openAiCompatibleCallAndRotation() {
        val server = MockWebServer().apply { start() }
        val base = server.url("/v1").toString()
        server.enqueue(MockResponse().setResponseCode(429).setBody("""{"error":"rate"}"""))
        server.enqueue(MockResponse().setBody("""{"choices":[{"message":{"role":"assistant","content":"{\"speech\":\"Hi\"}"}}]}"""))
        var clock = 0L
        val a = OpenAiCompatLlm(FreeProvider("A", base, "m1", "key-a"))
        val b = OpenAiCompatLlm(FreeProvider("B", base, "m2"))
        val r = RotatingLlm(listOf(a, b), now = { clock })
        assertEquals("""{"speech":"Hi"}""", r.generate("sys", "prompt"))
        val first = server.takeRequest()
        assertEquals("/v1/chat/completions", first.path)
        assertEquals("Bearer key-a", first.getHeader("Authorization"))
        assertTrue(first.body.readUtf8().contains("\"model\":\"m1\""))
        assertNull(server.takeRequest().getHeader("Authorization")) // key-less provider
        // A is resting now; B keeps answering.
        server.enqueue(MockResponse().setBody("""{"choices":[{"message":{"content":"again"}}]}"""))
        assertEquals("again", r.generate("s", "p"))
        assertTrue(server.takeRequest().body.readUtf8().contains("\"model\":\"m2\""))
        // Everyone exhausted -> error, so the show falls back to the next brain.
        server.enqueue(MockResponse().setResponseCode(429))
        clock += 1
        assertFailsWith<QuotaExceeded> { r.generate("s", "p") }
        server.shutdown()
    }

    @Test fun freeCloudModelsUseTheCheckedBrain() {
        val brain = OnDeviceBrain({ _, _ ->
            """{"speech":"","lines":[${(1..8).joinToString(",") { """{"who":"${if (it % 2 == 0) "cohost" else "host"}","text":"${"This is a substantive point about the story. ".repeat(3)}"}""" }}]}"""
        }, maxBriefingChars = 4_000)
        brain.startShow(Persona(), UserProfile(), emptyList(), emptyList())
        val ctx = ShowContext(now = ZonedDateTime.now(), profile = UserProfile(), drive = null)
        val seg = brain.next(Cue(CueType.DEEP_DIVE, listOf("part 1 of 5"), material = "m"), ctx)
        assertEquals(8, seg.lines.size)
        assertNotEquals(null, seg.lines.firstOrNull())
        assertNull(seg.song)
    }
}

@Suppress("unused") private val keepDuration = Duration.ZERO

class SpeechTextTest {
    @Test fun spellsOutSymbolsSoNothingIsSkipped() {
        assertEquals("It's 24 degrees, 40 percent chance of rain, doing 60 kilometres an hour.",
            SpeechText.normalize("It's 24°C, 40% chance of rain, doing 60 km/h."))
        assertEquals("Prices up 5 crore rupees and 1440 jobs and 3 dollars.",
            SpeechText.normalize("Prices up ₹5 crore & 1,440 jobs & \$3."))
        assertEquals("India versus England, for example today.", SpeechText.normalize("India vs England, e.g. today."))
        assertEquals("Great day", SpeechText.normalize("**Great** day 🚗"))
    }

    @Test fun chunksLongTextWithoutLosingWords() {
        val long = (1..60).joinToString(" ") { "word$it" } + ". Short one. " + (1..8).joinToString(", ") { "clause number $it here" } + "."
        val parts = SpeechText.chunks(long, max = 80)
        assertTrue(parts.all { it.length <= 80 }, parts.toString())
        val words = { s: String -> s.split(Regex("\\s+")).filter { it.isNotBlank() } }
        assertEquals(words(long), parts.flatMap(words))
        assertEquals(listOf("Hi there.", "How are you?"), SpeechText.chunks("Hi there. How are you?"))
    }
}
