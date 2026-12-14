package com.rj.core

import java.time.Duration
import java.time.ZonedDateTime

/** What kind of moment the RJ is asked to produce next. */
enum class CueType {
    OPENER,        // start of the drive
    LINK,          // between songs: back-announce + next pick
    NEWS_BREAK,    // a couple of topical stories, with web search (on request)
    HEADLINES,     // bulletin: world, national (India) and local top-10 headlines
    DEEP_DIVE,     // ~10-minute, two-voice deep dive on a headline topic not covered before
    FACT,          // a fresh, true "did you know" (on this day, etc.)
    DRIVING,       // a light word on how the driving is going (smooth streak, sharp stop...)
    PODCAST,       // two-host discussion of a topical issue
    QUIZ,          // one voice-quiz question (the engine runs a round of several)
    TRIVIA,        // something fun and true about where we are right now
    JOKE,          // a quick laugh
    AGENDA_NUDGE,  // something on the calendar is coming up
    WEATHER_CHECK, // weather turned / rain coming
    CHECK_IN,      // ask the driver something personal and listen
    TRAFFIC,       // empathise & entertain in a jam
    INBOX,         // new messages / emails worth mentioning
    RUNNING_LATE,  // traffic says they'll miss the start of the next meeting
    VEHICLE_ALERT, // low fuel/charge, check-engine light, alert from the car's app
    TAKE_A_BREAK,  // long or late drive: suggest a rest stop
    WELLBEING,     // heart rate elevated (watch): calm things down
    REPLY,         // driver said something
    SIGN_OFF,      // drive is ending
}

data class Cue(
    val type: CueType,
    val notes: List<String> = emptyList(),
    val userSaid: String? = null,
    /** Real source material to build the segment from (article text, headlines...). */
    val material: String? = null,
)

/**
 * Pure, testable rotation logic: decides what the next segment should be about so the show has rhythm
 * (music, chat, news, a podcast, a quiz, local trivia, personal moments) instead of the same patter.
 */
class ShowPlanner(
    private val agendaLookahead: Duration = Duration.ofMinutes(90),
    /** How often the headline bulletin comes round. */
    private val headlinesEvery: Duration = Duration.ofMinutes(30),
    private val headlinesFirstAfter: Duration = Duration.ofMinutes(3),
    /** The ~10-minute deep dive: first one after the first bulletin, then this often. */
    private val deepDiveEvery: Duration = Duration.ofMinutes(60),
    private val deepDiveFirstAfter: Duration = Duration.ofMinutes(12),
) {
    /** "Something interesting" between every other song, least recently used first, with minimum gaps. */
    private data class Feature(val type: CueType, val minGap: Duration)

    private val features = listOf(
        Feature(CueType.TRIVIA, Duration.ofMinutes(6)),
        Feature(CueType.FACT, Duration.ofMinutes(6)),
        Feature(CueType.QUIZ, Duration.ofMinutes(15)),
        Feature(CueType.PODCAST, Duration.ofMinutes(25)),
        Feature(CueType.JOKE, Duration.ofMinutes(15)),
        Feature(CueType.CHECK_IN, Duration.ofMinutes(25)),
    )
    private var lastDriving: ZonedDateTime? = null
    private val drivingAnnounced = mutableSetOf<Long>()

    private var startedAt: ZonedDateTime? = null
    private val lastRun = mutableMapOf<CueType, ZonedDateTime>()
    private var lastTraffic: ZonedDateTime? = null
    private var lastWeatherDesc: String? = null
    private var lastRainAlert: ZonedDateTime? = null
    private var lastLocality: String? = null
    private val nudgedEvents = mutableSetOf<String>()
    private val lateWarned = mutableSetOf<String>()
    private val vehicleAnnounced = mutableSetOf<String>()
    private val inboxAnnounced = mutableSetOf<String>()
    private var lastInbox: ZonedDateTime? = null
    private var lastBreak: ZonedDateTime? = null
    private var lastWellbeing: ZonedDateTime? = null
    var segmentsSinceTalkBreak = 0
        private set

    fun reset() {
        startedAt = null; lastRun.clear(); lastTraffic = null; lastWeatherDesc = null; lastRainAlert = null
        lastLocality = null; nudgedEvents.clear(); segmentsSinceTalkBreak = 0
        lateWarned.clear(); vehicleAnnounced.clear(); inboxAnnounced.clear(); lastInbox = null; lastBreak = null; lastWellbeing = null
        lastDriving = null; drivingAnnounced.clear()
    }

    /** The driver asked for a feature directly: count it as run so the rotation doesn't repeat it soon. */
    fun markRun(type: CueType, now: ZonedDateTime) { lastRun[type] = now; segmentsSinceTalkBreak = 0 }

    fun next(ctx: ShowContext): Cue {
        val now = ctx.now
        val start = startedAt
        if (start == null) {
            startedAt = now
            lastWeatherDesc = ctx.weather?.description
            lastLocality = ctx.drive?.locality
            lastBreak = now
            // The opener mentions anything already waiting, so don't announce it again.
            ctx.inbox.forEach { inboxAnnounced += it.id }
            ctx.vehicle?.let { v -> vehicleKeys(v).forEach { vehicleAnnounced += it } }
            ctx.nextEvent()?.let { if (Duration.between(now, it.start) <= agendaLookahead) nudgedEvents += key(it) }
            return Cue(CueType.OPENER, openerNotes(ctx))
        }

        // 1. Time-sensitive things first.
        val next = ctx.nextEvent()
        val traffic = ctx.traffic
        if (next != null && traffic != null && next.start.isAfter(now)) {
            val late = Duration.between(next.start, traffic.arrival(now)).toMinutes()
            if (late >= 3 && key(next) !in lateWarned) {
                lateWarned += key(next)
                nudgedEvents += key(next)
                return talk(Cue(CueType.RUNNING_LATE, listOf("about $late min late for '${next.title}'" +
                    (next.organizer?.let { ", organiser $it" } ?: ""))))
            }
        }

        ctx.vehicle?.let { v ->
            val fresh = vehicleKeys(v).filter { it !in vehicleAnnounced }
            if (fresh.isNotEmpty()) {
                vehicleAnnounced += fresh
                return talk(Cue(CueType.VEHICLE_ALERT, fresh))
            }
        }

        val newInbox = ctx.inbox.filter { it.id !in inboxAnnounced }
        if (newInbox.any { it.vip }) return inbox(newInbox, now)

        ctx.nextEvent()?.let { e ->
            val until = Duration.between(now, e.start)
            if (!until.isNegative && until <= agendaLookahead && key(e) !in nudgedEvents) {
                nudgedEvents += key(e)
                return talk(Cue(CueType.AGENDA_NUDGE, listOf("'${e.title}' starts in ${until.toMinutes()} min" +
                        (e.location?.let { " at $it" } ?: ""))))
            }
        }

        ctx.drive?.takeIf { it.inSlowTraffic }?.let { d ->
            if (lastTraffic == null || Duration.between(lastTraffic, now) > Duration.ofMinutes(12)) {
                lastTraffic = now
                return talk(Cue(CueType.TRAFFIC, listOf("crawling for ${d.crawlingFor.toMinutes()} min")))
            }
        }

        ctx.drive?.let { d ->
            val sinceBreak = Duration.between(lastBreak ?: start, now)
            val lateNight = now.hour >= 23 || now.hour < 5
            val tired = ctx.health?.shortSleep == true
            val due = sinceBreak >= Duration.ofMinutes(115) ||
                ((lateNight || tired) && sinceBreak >= Duration.ofMinutes(60) && d.elapsed >= Duration.ofMinutes(60))
            if (due) {
                lastBreak = now
                return talk(Cue(CueType.TAKE_A_BREAK, listOfNotNull(
                    "driving for ${d.elapsed.toMinutes()} min",
                    if (lateNight) "it's late" else null,
                    if (tired) "short on sleep last night" else null,
                )))
            }
        }

        ctx.health?.takeIf { it.elevated(now) }?.let { h ->
            if (lastWellbeing == null || Duration.between(lastWellbeing, now) > Duration.ofMinutes(30)) {
                lastWellbeing = now
                return talk(Cue(CueType.WELLBEING, listOf("heart rate ${h.latestHeartRate} vs resting ${h.restingHeartRate ?: "unknown"}")))
            }
        }

        ctx.weather?.let { w ->
            val rainSoon = (w.precipitationChanceNext3h ?: 0) >= 60
            val changed = lastWeatherDesc != null && lastWeatherDesc != w.description
            lastWeatherDesc = w.description
            if (rainSoon && (lastRainAlert == null || Duration.between(lastRainAlert, now) > Duration.ofHours(2))) {
                lastRainAlert = now
                return talk(Cue(CueType.WEATHER_CHECK, listOf("${w.precipitationChanceNext3h}% chance of rain soon")))
            }
            if (changed) return talk(Cue(CueType.WEATHER_CHECK, listOf("weather just changed to ${w.description}")))
        }

        // 2. Entering a new town is the perfect trivia moment.
        val locality = ctx.drive?.locality
        if (locality != null && locality != lastLocality) {
            val previous = lastLocality
            lastLocality = locality
            val sinceTrivia = lastRun[CueType.TRIVIA]?.let { Duration.between(it, now) } ?: Duration.ofDays(1)
            if (previous != null && sinceTrivia >= Duration.ofMinutes(8)) {
                lastRun[CueType.TRIVIA] = now
                return talk(Cue(CueType.TRIVIA, listOf("we just entered $locality")))
            }
        }

        // 3. Messages and emails: rounded up every few minutes rather than one by one.
        if (newInbox.isNotEmpty() && (lastInbox == null || Duration.between(lastInbox, now) >= Duration.ofMinutes(5))) {
            return inbox(newInbox, now)
        }

        // 4. A word on the driving: a notable moment (once in a while), or praise for a long smooth stretch.
        ctx.driving?.let { d ->
            val sinceLast = lastDriving?.let { Duration.between(it, now) } ?: Duration.ofDays(1)
            val fresh = d.recent.filter { it.atMs !in drivingAnnounced }
            if (fresh.isNotEmpty() && sinceLast >= Duration.ofMinutes(10)) {
                fresh.forEach { drivingAnnounced += it.atMs }
                lastDriving = now
                return talk(Cue(CueType.DRIVING, listOf("just now: " + fresh.joinToString(", ") { it.kind.spoken }, "overall: ${d.render()}")))
            }
            if (d.smoothMinutes >= 25 && sinceLast >= Duration.ofMinutes(40) && Duration.between(start, now) >= Duration.ofMinutes(25)) {
                lastDriving = now
                return talk(Cue(CueType.DRIVING, listOf("praise: silky smooth for ${d.smoothMinutes} minutes", "overall: ${d.render()}")))
            }
        }

        // 5. Every other song: something. News first when it's due, then the deep dive, then the rotation.
        if (segmentsSinceTalkBreak >= 1) {
            fun due(type: CueType, first: Duration, every: Duration): Boolean {
                val last = lastRun[type] ?: return Duration.between(start, now) >= first
                return Duration.between(last, now) >= every
            }
            if (ctx.online && due(CueType.HEADLINES, headlinesFirstAfter, headlinesEvery)) {
                lastRun[CueType.HEADLINES] = now
                return talk(Cue(CueType.HEADLINES))
            }
            val sinceHeadlines = lastRun[CueType.HEADLINES]?.let { Duration.between(it, now) } ?: Duration.ZERO
            if (ctx.online && sinceHeadlines >= Duration.ofMinutes(5) && due(CueType.DEEP_DIVE, deepDiveFirstAfter, deepDiveEvery)) {
                lastRun[CueType.DEEP_DIVE] = now
                return talk(Cue(CueType.DEEP_DIVE))
            }
            val pick = features
                .filter { f -> lastRun[f.type]?.let { Duration.between(it, now) >= f.minGap } ?: true }
                .minByOrNull { f -> lastRun[f.type]?.toEpochSecond() ?: (Long.MIN_VALUE + features.indexOf(f)) }
            if (pick != null) {
                lastRun[pick.type] = now
                val notes = if (pick.type == CueType.TRIVIA && locality != null) listOf("we're in $locality") else emptyList()
                return talk(Cue(pick.type, notes))
            }
        }

        segmentsSinceTalkBreak++
        return Cue(CueType.LINK)
    }

    private fun talk(c: Cue): Cue { segmentsSinceTalkBreak = 0; return c }

    private fun inbox(items: List<InboxItem>, now: ZonedDateTime): Cue {
        items.forEach { inboxAnnounced += it.id }
        lastInbox = now
        return talk(Cue(CueType.INBOX, items.map { m ->
            "${m.app} from ${m.from}${if (m.count > 1) " (${m.count})" else ""}${if (m.canReply) " (can reply)" else ""}"
        }))
    }

    private fun vehicleKeys(v: VehicleStatus): List<String> = buildList {
        if (v.checkEngine == true) add("check-engine light is on")
        if (v.lowEnergy) add(listOfNotNull(
            v.fuelPercent?.let { "fuel at $it%" }, v.batteryPercent?.let { "charge at $it%" }, v.rangeKm?.let { "about $it km range" },
        ).joinToString(", ").ifEmpty { "running low on energy" })
        v.coolantC?.takeIf { it >= 110 }?.let { add("engine running hot (${it}°C)") }
        addAll(v.alerts)
    }

    private fun openerNotes(ctx: ShowContext): List<String> = buildList {
        add("it's ${ShowContext.partOfDay(ctx.now)} on a ${ctx.now.dayOfWeek.name.lowercase()}")
        ctx.nextEvent()?.let { add("first thing on the agenda: ${it.title}") }
        ctx.weather?.let { add("weather: ${it.description}, ${it.temperatureC.toInt()}°C") }
        ctx.drive?.destination?.let { add("heading to $it") }
    }

    private fun key(e: CalendarEvent) = "${e.title}@${e.start.toEpochSecond()}"
}
