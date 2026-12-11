import java.net.URI
import java.security.MessageDigest

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// Free, on-device neural voice: sherpa-onnx (runs the Kokoro voice model) and piper-phonemize (turns text
// into speech sounds). Both ship as AARs on their GitHub releases, not on Maven, so fetch them once,
// check their SHA-256, and keep them in app/libs (git-ignored).
val nativeAars = listOf(
    Triple(
        "sherpa-onnx-2.0.4.aar",
        "https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.4/sherpa-onnx-2.0.4.aar",
        "1a0408dd0b315e20c2f7a340476c56e5581e923f44e0dc38e9f7750640905efc",
    ),
    Triple(
        "piper-phonemize-1.6.1.aar",
        "https://github.com/csukuangfj/piper-phonemize/releases/download/v1.6.1/piper-phonemize-1.6.1.aar",
        "e8cf1b31c85a199f3258144bc5c4c23b1ce942c3e5ed7fea7dd0d4227980e285",
    ),
)
val libsDir = file("libs").apply { mkdirs() }
fun sha256(f: File): String = MessageDigest.getInstance("SHA-256")
    .digest(f.readBytes()).joinToString("") { "%02x".format(it) }
nativeAars.forEach { (name, url, hash) ->
    val f = File(libsDir, name)
    if (!f.exists() || sha256(f) != hash) {
        logger.lifecycle("Downloading $name")
        URI(url).toURL().openStream().use { input -> f.outputStream().use { input.copyTo(it) } }
        check(sha256(f) == hash) { "Checksum mismatch for $name" }
    }
}

android {
    namespace = "com.rj.app"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.rj.app"
        minSdk = 31 // on-device AI (Gemini Nano / Gemma) needs Android 12+
        targetSdk = 35
        versionCode = 5
        versionName = "0.5.0"
        // The phone is arm64; skipping other CPU types keeps the APK smaller.
        ndk { abiFilters += listOf("arm64-v8a") }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            // Debug-signed so CI artifacts install directly; use your own keystore for Play.
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures {
        compose = true
    }
    packaging {
        jniLibs {
            pickFirsts += setOf("**/libc++_shared.so")
            useLegacyPackaging = true
        }
        resources {
            excludes += setOf(
                "/META-INF/{AL2.0,LGPL2.1}",
                "META-INF/DEPENDENCIES",
                "META-INF/LICENSE*",
                "META-INF/NOTICE*",
                "META-INF/versions/9/OSGI-INF/MANIFEST.MF",
                "META-INF/versions/9/previous-compilation-data.bin",
            )
        }
    }
    lint {
        abortOnError = false
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

dependencies {
    implementation(project(":core"))

    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.compose.ui:ui-tooling-preview")
    debugImplementation("androidx.compose.ui:ui-tooling")

    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("androidx.health.connect:connect-client:1.1.0-alpha11")

    // On-device AI: Gemini Nano through Android AICore (ML Kit Prompt API), and Gemma 4 through LiteRT-LM.
    implementation("com.google.mlkit:genai-prompt:1.0.0-beta5")
    implementation("com.google.ai.edge.litertlm:litertlm-android:0.18.1")

    // Free on-device neural voice (Kokoro) and model unpacking.
    implementation(files("libs/sherpa-onnx-2.0.4.aar", "libs/piper-phonemize-1.6.1.aar"))
    implementation("org.apache.commons:commons-compress:1.27.1")
}
