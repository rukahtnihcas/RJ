package com.rj.core

/**
 * Prepares text for a speech engine so nothing gets dropped: symbols and abbreviations become words,
 * stray markup and emoji go, and long passages are cut into short chunks (neural voices like Kokoro
 * silently truncate anything past their per-sentence limit).
 */
object SpeechText {
    private val replacements = listOf(
        Regex("(\\d)\\s?°\\s?C\\b") to "$1 degrees",
        Regex("(\\d)\\s?°\\s?F\\b") to "$1 degrees Fahrenheit",
        Regex("°") to " degrees",
        Regex("(?i)\\bkm/h\\b|\\bkmph\\b") to "kilometres an hour",
        Regex("(?i)(\\d)\\s?km\\b") to "$1 kilometres",
        Regex("(\\d)\\s?%") to "$1 percent",
        Regex("₹\\s?(\\d[\\d,]*(?:\\.\\d+)?)\\s?(cr|crore)\\b", RegexOption.IGNORE_CASE) to "$1 crore rupees",
        Regex("₹\\s?(\\d[\\d,]*(?:\\.\\d+)?)\\s?(lakh|lakhs)\\b", RegexOption.IGNORE_CASE) to "$1 lakh rupees",
        Regex("₹\\s?(\\d[\\d,]*(?:\\.\\d+)?)") to "$1 rupees",
        Regex("(?i)\\bRs\\.?\\s?(\\d[\\d,]*(?:\\.\\d+)?)") to "$1 rupees",
        Regex("\\$\\s?(\\d[\\d,]*(?:\\.\\d+)?)\\s?(bn|billion)\\b", RegexOption.IGNORE_CASE) to "$1 billion dollars",
        Regex("\\$\\s?(\\d[\\d,]*(?:\\.\\d+)?)\\s?(m|million)\\b", RegexOption.IGNORE_CASE) to "$1 million dollars",
        Regex("\\$\\s?(\\d[\\d,]*(?:\\.\\d+)?)") to "$1 dollars",
        Regex("£\\s?(\\d[\\d,]*(?:\\.\\d+)?)") to "$1 pounds",
        Regex("€\\s?(\\d[\\d,]*(?:\\.\\d+)?)") to "$1 euros",
        Regex("\\s&\\s") to " and ",
        Regex("(?i)\\be\\.g\\.") to "for example",
        Regex("(?i)\\bi\\.e\\.") to "that is",
        Regex("(?i)\\betc\\.") to "et cetera",
        Regex("(?i)\\bvs\\.?(?=\\s)") to "versus",
        Regex("(?i)\\bapprox\\.") to "approximately",
        Regex("(?i)\\bDr\\.(?=\\s[A-Z])") to "Doctor",
        Regex("(?i)\\bMr\\.(?=\\s)") to "Mister",
        Regex("(?i)\\bMrs\\.(?=\\s)") to "Missus",
        Regex("(?i)\\bSt\\.(?=\\s[A-Z])") to "Saint",
        Regex("(\\d),(\\d{3})") to "$1$2",                    // 1,440 -> 1440 so it's read as one number
        Regex("https?://\\S+") to "",
        Regex("[*_#`~|<>\\[\\]{}]") to " ",
        Regex("[\\p{So}\\p{Cn}\\p{Cs}]") to " ",               // emoji and other symbols
        Regex("\\s*[–—]\\s*") to ", ",
        Regex("\\s+") to " ",
    )

    fun normalize(text: String): String =
        replacements.fold(text) { acc, (re, rep) -> re.replace(acc, rep) }.trim()

    /**
     * Split into pieces of at most [max] characters: at sentence ends first, then at commas/semicolons,
     * then at spaces. No words are lost or merged.
     */
    fun chunks(text: String, max: Int = 180): List<String> {
        val out = mutableListOf<String>()
        for (sentence in Regex("(?<=[.!?])\\s+").split(text.trim()).filter { it.isNotBlank() }) {
            if (sentence.length <= max) { out += sentence; continue }
            var current = StringBuilder()
            for (clause in Regex("(?<=[,;:])\\s+").split(sentence)) {
                if (clause.length > max) {
                    // Very long clause: fall back to word boundaries.
                    for (word in clause.split(' ')) {
                        if (current.isNotEmpty() && current.length + word.length + 1 > max) { out += current.toString(); current = StringBuilder() }
                        if (current.isNotEmpty()) current.append(' ')
                        current.append(word)
                    }
                } else {
                    if (current.isNotEmpty() && current.length + clause.length + 1 > max) { out += current.toString(); current = StringBuilder() }
                    if (current.isNotEmpty()) current.append(' ')
                    current.append(clause)
                }
            }
            if (current.isNotEmpty()) out += current.toString()
        }
        return out
    }
}
