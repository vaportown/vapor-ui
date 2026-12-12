#!/usr/bin/env python3
# Copyright 2026 XTE Industries LLC
# SPDX-License-Identifier: FSL-1.1-MIT
"""Compile the Android adapter against the SDK and exercise its choices without a device."""

import os
from pathlib import Path
import subprocess
import tempfile

root = Path(__file__).resolve().parents[1]
sdk = os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT")
if not sdk:
    raise SystemExit("Set ANDROID_HOME to the Android SDK with platform 36 installed.")
android = Path(sdk) / "platforms/android-36/android.jar"
if not android.is_file():
    raise SystemExit(f"Install Android SDK platform 36. Missing {android}")
with tempfile.TemporaryDirectory() as classes:
    sources = root / "android/src"
    subprocess.run(["javac", "--release", "17", "-d", classes, "-cp", android,
                    sources / "main/java/town/vapor/ui/VaporHaptics.java",
                    sources / "test/java/town/vapor/ui/VaporHapticsTest.java"], check=True)
    subprocess.run(["java", "-ea", "-cp", os.pathsep.join([classes, str(android)]),
                    "town.vapor.ui.VaporHapticsTest", root / "fixtures/mobile-haptics-v1.tsv"], check=True)
