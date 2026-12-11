package com.rj.app.context

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.location.Location
import android.os.SystemClock
import com.rj.core.DrivingAnalyzer
import com.rj.core.DrivingStyle
import kotlin.math.sqrt

/**
 * Feeds the phone's motion sensors and GPS into [DrivingAnalyzer]. The accelerometer reading has gravity
 * removed and is projected onto the horizontal plane (using the gravity vector), so it measures braking,
 * acceleration and cornering forces whichever way the phone sits in its mount. The gyroscope spots the
 * phone being picked up while moving.
 */
class DrivingSensors(context: Context) : SensorEventListener {
    private val sensors = context.getSystemService(SensorManager::class.java)
    private val analyzer = DrivingAnalyzer()
    private val gravity = FloatArray(3)
    private var haveGravity = false
    // Light smoothing so road bumps don't count as harsh events.
    private var smoothed = 0.0

    fun start() {
        synchronized(analyzer) { analyzer.reset() }
        smoothed = 0.0
        listOf(Sensor.TYPE_GRAVITY, Sensor.TYPE_LINEAR_ACCELERATION, Sensor.TYPE_GYROSCOPE).forEach { type ->
            sensors.getDefaultSensor(type)?.let { sensors.registerListener(this, it, SensorManager.SENSOR_DELAY_GAME) }
        }
    }

    fun stop() = sensors.unregisterListener(this)

    fun onLocation(loc: Location) = synchronized(analyzer) {
        if (loc.hasSpeed()) analyzer.onGps(SystemClock.elapsedRealtime(), loc.speed.toDouble(), if (loc.hasBearing()) loc.bearing.toDouble() else null)
    }

    fun snapshot(): DrivingStyle = synchronized(analyzer) { analyzer.snapshot(SystemClock.elapsedRealtime()) }

    override fun onSensorChanged(e: SensorEvent) {
        val now = SystemClock.elapsedRealtime()
        when (e.sensor.type) {
            Sensor.TYPE_GRAVITY -> { System.arraycopy(e.values, 0, gravity, 0, 3); haveGravity = true }
            Sensor.TYPE_LINEAR_ACCELERATION -> {
                val (x, y, z) = Triple(e.values[0].toDouble(), e.values[1].toDouble(), e.values[2].toDouble())
                val horizontal = if (haveGravity) {
                    val g = sqrt((gravity[0] * gravity[0] + gravity[1] * gravity[1] + gravity[2] * gravity[2]).toDouble()).coerceAtLeast(1e-3)
                    // Remove the vertical component (bumps, potholes) and keep what's in the road plane.
                    val vertical = (x * gravity[0] + y * gravity[1] + z * gravity[2]) / g
                    sqrt((x * x + y * y + z * z - vertical * vertical).coerceAtLeast(0.0))
                } else sqrt(x * x + y * y + z * z)
                smoothed = smoothed * 0.8 + horizontal * 0.2
                synchronized(analyzer) { analyzer.onAccel(now, smoothed) }
            }
            Sensor.TYPE_GYROSCOPE -> {
                val r = sqrt((e.values[0] * e.values[0] + e.values[1] * e.values[1] + e.values[2] * e.values[2]).toDouble())
                synchronized(analyzer) { analyzer.onGyro(now, r) }
            }
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
}
