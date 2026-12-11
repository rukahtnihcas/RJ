package com.rj.core

import kotlin.math.abs
import kotlin.math.max

/** One notable moment in how the car is being driven. */
data class DrivingEvent(val kind: Kind, val atMs: Long, val strength: Double) {
    enum class Kind(val spoken: String) {
        HARSH_BRAKE("a sharp stop"),
        HARSH_ACCEL("a punchy getaway"),
        SHARP_TURN("a tight, quick corner"),
        PHONE_HANDLED("the phone being picked up while moving"),
    }
}

/** Driving style so far this trip. */
data class DrivingStyle(
    /** 0-100: 100 is silky smooth. */
    val score: Int,
    val harshBrakes: Int,
    val harshAccels: Int,
    val sharpTurns: Int,
    val phoneHandled: Int,
    val topSpeedKph: Int,
    val minutesAbove100: Int,
    val stopStarts: Int,
    val smoothMinutes: Int,
    val recent: List<DrivingEvent>,
) {
    fun render(): String = buildString {
        append("smoothness $score/100")
        if (harshBrakes > 0) append(", $harshBrakes sharp stops")
        if (harshAccels > 0) append(", $harshAccels punchy getaways")
        if (sharpTurns > 0) append(", $sharpTurns quick corners")
        if (phoneHandled > 0) append(", phone picked up $phoneHandled times while moving")
        append(", top speed $topSpeedKph km/h")
        if (minutesAbove100 > 0) append(", $minutesAbove100 min above 100 km/h")
        if (stopStarts > 0) append(", $stopStarts stop-starts")
        if (smoothMinutes >= 10) append(", smooth for the last $smoothMinutes min")
    }
}

/**
 * Reads driving behaviour from the phone: GPS speed/heading (longitudinal and cornering forces from
 * speed change and turn rate) plus the accelerometer (gravity removed, horizontal plane, so it works
 * whatever way the phone is mounted) and gyroscope (phone being handled). Pure logic, fed by the app.
 */
class DrivingAnalyzer(
    private val brakeMs2: Double = 3.0,   // ~0.3 g
    private val accelMs2: Double = 2.8,
    private val cornerMs2: Double = 3.5,
    private val handledRadS: Double = 3.0,
) {
    private var lastSpeed: Double? = null
    private var lastSpeedAt = 0L
    private var lastBearing: Double? = null
    private var lastBearingAt = 0L
    private var distanceM = 0.0
    private var topSpeed = 0.0
    private var fastMs = 0L
    private var stopped = true
    private var stopStarts = 0
    private val events = mutableListOf<DrivingEvent>()
    private var lastEventAt = mutableMapOf<DrivingEvent.Kind, Long>()
    private var startedAt = -1L
    private var accelHighSince = -1L
    private var accelPeak = 0.0
    private var currentSpeed = 0.0
    /** Speed change between the last two GPS fixes (m/s): negative while slowing. */
    private var speedTrend = 0.0

    fun reset() {
        lastSpeed = null; lastBearing = null; distanceM = 0.0; topSpeed = 0.0; fastMs = 0
        stopped = true; stopStarts = 0; events.clear(); lastEventAt.clear(); startedAt = -1; accelHighSince = -1
    }

    private fun record(kind: DrivingEvent.Kind, at: Long, strength: Double, debounceMs: Long = 5_000) {
        if (at - (lastEventAt[kind] ?: Long.MIN_VALUE / 2) < debounceMs) return
        lastEventAt[kind] = at
        events += DrivingEvent(kind, at, strength)
    }

    /** GPS fix: speed in m/s, bearing in degrees (null if unknown). */
    fun onGps(atMs: Long, speedMps: Double, bearingDeg: Double?) {
        if (startedAt < 0) startedAt = atMs
        currentSpeed = speedMps
        val prev = lastSpeed
        speedTrend = if (prev != null) speedMps - prev else 0.0
        if (prev != null) {
            val dt = (atMs - lastSpeedAt) / 1000.0
            if (dt in 0.5..4.0) {
                val a = (speedMps - prev) / dt
                if (a <= -brakeMs2 && prev > 4) record(DrivingEvent.Kind.HARSH_BRAKE, atMs, -a)
                if (a >= accelMs2 && speedMps > 2) record(DrivingEvent.Kind.HARSH_ACCEL, atMs, a)
                distanceM += (prev + speedMps) / 2 * dt
                if (speedMps > 100 / 3.6) fastMs += (dt * 1000).toLong()
            }
        }
        // Cornering force = speed x turn rate.
        if (bearingDeg != null && speedMps > 5) {
            lastBearing?.let { b ->
                val dt = (atMs - lastBearingAt) / 1000.0
                if (dt in 0.5..4.0) {
                    var d = abs(bearingDeg - b) % 360
                    if (d > 180) d = 360 - d
                    val lateral = speedMps * Math.toRadians(d) / dt
                    if (lateral >= cornerMs2) record(DrivingEvent.Kind.SHARP_TURN, atMs, lateral)
                }
            }
            lastBearing = bearingDeg; lastBearingAt = atMs
        }
        if (stopped && speedMps > 4) { stopped = false; stopStarts++ }
        if (!stopped && speedMps < 0.5) stopped = true
        topSpeed = max(topSpeed, speedMps)
        lastSpeed = speedMps; lastSpeedAt = atMs
    }

    /**
     * Accelerometer sample: horizontal acceleration magnitude (m/s², gravity removed). A sustained
     * spike (>0.4 s) is classified with the GPS speed trend: slowing = brake, speeding up = accel,
     * otherwise a corner.
     */
    fun onAccel(atMs: Long, horizontalMs2: Double) {
        val threshold = minOf(brakeMs2, accelMs2) + 0.7
        if (horizontalMs2 >= threshold && currentSpeed > 3) {
            if (accelHighSince < 0) { accelHighSince = atMs; accelPeak = 0.0 }
            accelPeak = max(accelPeak, horizontalMs2)
            if (atMs - accelHighSince >= 400) {
                val kind = when {
                    speedTrend < -0.5 -> DrivingEvent.Kind.HARSH_BRAKE
                    speedTrend > 0.5 -> DrivingEvent.Kind.HARSH_ACCEL
                    else -> DrivingEvent.Kind.SHARP_TURN
                }
                record(kind, atMs, accelPeak)
                accelHighSince = -1
            }
        } else accelHighSince = -1
    }

    /** Gyroscope: rotation rate magnitude (rad/s). Big rotations while moving = phone in hand. */
    fun onGyro(atMs: Long, radPerSec: Double) {
        if (radPerSec >= handledRadS && currentSpeed > 3) record(DrivingEvent.Kind.PHONE_HANDLED, atMs, radPerSec, debounceMs = 30_000)
    }

    fun snapshot(nowMs: Long): DrivingStyle {
        val count = { k: DrivingEvent.Kind -> events.count { it.kind == k } }
        val b = count(DrivingEvent.Kind.HARSH_BRAKE)
        val a = count(DrivingEvent.Kind.HARSH_ACCEL)
        val t = count(DrivingEvent.Kind.SHARP_TURN)
        val p = count(DrivingEvent.Kind.PHONE_HANDLED)
        val km = max(distanceM / 1000.0, 5.0)
        val penalty = (6.0 * b + 4.0 * a + 4.0 * t + 8.0 * p) * 10.0 / km
        val lastEvent = events.lastOrNull()?.atMs ?: startedAt
        return DrivingStyle(
            score = (100 - penalty).toInt().coerceIn(0, 100),
            harshBrakes = b, harshAccels = a, sharpTurns = t, phoneHandled = p,
            topSpeedKph = (topSpeed * 3.6).toInt(),
            minutesAbove100 = (fastMs / 60_000).toInt(),
            stopStarts = max(0, stopStarts - 1),
            smoothMinutes = if (lastEvent < 0) 0 else ((nowMs - lastEvent) / 60_000).toInt(),
            recent = events.filter { nowMs - it.atMs <= 3 * 60_000 },
        )
    }
}
