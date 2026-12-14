package com.rj.core

/** The three headline lists read in a bulletin. */
data class Bulletins(
    val world: List<NewsItem>,
    val national: List<NewsItem>,
    val local: List<NewsItem>,
    val nationalLabel: String = "India",
    val localLabel: String? = null,
) {
    val isEmpty get() = world.isEmpty() && national.isEmpty() && local.isEmpty()
    fun all() = world + national + local
}

/** Turns headline lists into a radio bulletin, read exactly (no AI rewriting, so nothing is made up). */
object NewsBulletin {
    private val ordinals = listOf("One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten")

    /** Strip the source suffix and live-blog clutter from a Google News title. */
    fun clean(title: String): String = title
        .replace(Regex("\\s+[-|–—]\\s+[^-|–—]{2,60}$"), "")       // " - The Hindu"
        .replace(Regex("(?i)^(live|live updates|watch|video|breaking)\\s*[:|-]\\s*"), "")
        .replace(Regex("(?i)\\s*[|:-]\\s*live updates?$"), "")
        .replace(Regex("\\s+"), " ")
        .trim()
        .let { if (it.endsWith(".") || it.endsWith("?") || it.endsWith("!")) it else "$it." }

    /** One section ("Here are the top ten world headlines. One. ..."), as separate lines for the transcript. */
    fun section(label: String, items: List<NewsItem>, max: Int = 10): List<String> {
        val picked = items.map { clean(it.title) }.distinct().take(max)
        if (picked.isEmpty()) return emptyList()
        val count = if (picked.size == 10) "ten" else picked.size.toString()
        return listOf("Here are the top $count $label headlines.") +
            picked.mapIndexed { i, t -> "${ordinals.getOrElse(i) { "${i + 1}" }}. $t" }
    }

    /** The whole bulletin: world, national, then local, alternating presenters for each section. */
    fun script(b: Bulletins): List<SpokenLine> = buildList {
        section("world", b.world).forEach { add(SpokenLine(Speaker.HOST, it)) }
        section(b.nationalLabel, b.national).forEach { add(SpokenLine(Speaker.COHOST, it)) }
        b.localLabel?.let { label -> section(label, b.local).forEach { add(SpokenLine(Speaker.HOST, it)) } }
    }
}

/** Picks deep-dive topics never covered before, and structures the ~10 minutes into parts. */
object DeepDive {
    /** Five parts of roughly two minutes each. */
    val PARTS = listOf(
        "What happened: the story itself, told clearly",
        "How we got here: the background and history",
        "Who's involved and the different sides of the argument",
        "What it means, especially for people in India and for the listener",
        "What happens next, what to watch for, and one question for the listener",
    )

    private val stop = setOf("about", "after", "again", "against", "amid", "among", "before", "being", "could", "first", "from",
        "have", "into", "more", "news", "over", "said", "says", "than", "that", "their", "there", "these", "they", "this",
        "today", "under", "what", "when", "where", "which", "while", "will", "with", "would", "year", "years", "live", "updates")

    fun keywords(title: String): Set<String> =
        QuizJudge.normalize(NewsBulletin.clean(title)).split(' ').filter { it.length >= 4 && it !in stop }.toSet()

    fun seenKey(item: NewsItem) = "deepdive:" + keywords(item.title).sorted().joinToString(" ")

    /** The most "deep-dive-able" headline whose subject hasn't been covered in earlier deep dives. */
    fun pickTopic(candidates: List<NewsItem>, seen: SeenStore): NewsItem? {
        val previous = seen.recent("deepdive:", 200).map { it.removePrefix("deepdive:").split(' ').toSet() }
        return candidates
            .filter { keywords(it.title).size >= 3 }
            .filter { c ->
                val k = keywords(c.title)
                previous.none { p -> p.isNotEmpty() && (k intersect p).size.toDouble() / minOf(k.size, p.size) >= 0.4 }
            }
            // Prefer substantive stories: national/world over local, longer headlines.
            .maxByOrNull { (if (it.scope == NewsScope.LOCAL) 0 else 10) + keywords(it.title).size }
    }

    fun cue(topic: NewsItem, material: String, part: Int, alreadySaid: List<String>): Cue = Cue(
        type = CueType.DEEP_DIVE,
        notes = buildList {
            add("topic: ${NewsBulletin.clean(topic.title)}")
            add("part ${part + 1} of ${PARTS.size}: ${PARTS[part]}")
            if (alreadySaid.isNotEmpty()) add("already covered in earlier parts (don't repeat): " + alreadySaid.joinToString(" / ").take(800))
        },
        material = material,
    )
}
