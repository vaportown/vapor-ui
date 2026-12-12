// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
package town.vapor.ui;

import android.view.HapticFeedbackConstants;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.EnumSet;

public final class VaporHapticsTest {
    // spec[verify ui.seam.data]
    public static void main(String[] args) throws Exception {
        var rows = Files.readAllLines(Path.of(args[0]));
        var expected = EnumSet.allOf(VaporHaptics.Event.class);
        var header = rows.remove(0).split("\t");
        assert Arrays.equals(header, new String[] {"event", "ios", "android28", "android30", "android34"});
        var haptics = new VaporHaptics();
        assert VaporHaptics.selection("a", "b") == VaporHaptics.Event.SELECTION_CHANGED;
        assert VaporHaptics.selection("a", new String("a")) == null;
        assert VaporHaptics.selection(null, "a") == null;
        assert VaporHaptics.selection("a", null) == null;
        assert haptics.effect(null, 36, true) == HapticFeedbackConstants.NO_HAPTICS;
        for (String row : rows) {
            String[] cells = row.split("\t");
            assert cells.length == header.length : row;
            var event = VaporHaptics.Event.valueOf(cells[0]);
            assert expected.remove(event) : "Repeated event: " + event;
            for (int sdk = 28; sdk <= 36; sdk++) {
                String name = cells[sdk < 30 ? 2 : sdk < 34 ? 3 : 4];
                int constant = name.equals("none") ? HapticFeedbackConstants.NO_HAPTICS
                    : HapticFeedbackConstants.class.getField(name).getInt(null);
                assert haptics.effect(event, sdk, true) == constant : row + " at API " + sdk;
                assert haptics.effect(event, sdk, false) == HapticFeedbackConstants.NO_HAPTICS;
                haptics.setRecording(true);
                assert haptics.effect(event, sdk, true) == HapticFeedbackConstants.NO_HAPTICS;
                haptics.setRecording(false);
                haptics.setEnabled(false);
                assert haptics.effect(event, sdk, true) == HapticFeedbackConstants.NO_HAPTICS;
                haptics.setEnabled(true);
            }
        }
        assert expected.isEmpty() : "Missing events: " + expected;
        System.out.println("Mobile haptic roles and silence rules passed for Android API levels 28 through 36.");
    }
}
