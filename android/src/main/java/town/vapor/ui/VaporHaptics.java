// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
package town.vapor.ui;

import android.os.Build;
import android.view.HapticFeedbackConstants;
import android.view.View;

/** Share one instance across custom controls. Call on the UI thread, alongside the visible change. */
// spec[impl ui.seam.data]
public final class VaporHaptics {
    enum Event { SELECTION_CHANGED, ACTIONS_REVEALED, COMPLETED, FAILED, NEEDS_YOU }

    private boolean enabled = true;
    private boolean recording;

    public void setEnabled(boolean enabled) { this.enabled = enabled; }
    public void setRecording(boolean recording) { this.recording = recording; }

    /** Call from the gesture that moved the selector, never from a redraw or a restored value. */
    public boolean selectionChanged(View view, Object before, Object after) {
        return play(view, selection(before, after));
    }

    /** Only for a custom long press. The system handles a standard long click. */
    public boolean actionsRevealed(View view) { return play(view, Event.ACTIONS_REVEALED); }
    public boolean completed(View view) { return play(view, Event.COMPLETED); }
    public boolean failed(View view) { return play(view, Event.FAILED); }
    public boolean needsYou(View view) { return play(view, Event.NEEDS_YOU); }

    static Event selection(Object before, Object after) {
        return before != null && after != null && !before.equals(after) ? Event.SELECTION_CHANGED : null;
    }

    private boolean play(View view, Event event) {
        boolean foreground = view.isShown() && view.hasWindowFocus()
            && view.getWindowVisibility() == View.VISIBLE && view.isHapticFeedbackEnabled();
        int constant = effect(event, Build.VERSION.SDK_INT, foreground);
        return constant != HapticFeedbackConstants.NO_HAPTICS && view.performHapticFeedback(constant);
    }

    int effect(Event event, int sdk, boolean foreground) {
        if (event == null || !enabled || recording || !foreground) return HapticFeedbackConstants.NO_HAPTICS;
        return switch (event) {
            case SELECTION_CHANGED -> sdk >= 34 ? HapticFeedbackConstants.SEGMENT_TICK
                : sdk >= 23 ? HapticFeedbackConstants.CONTEXT_CLICK : HapticFeedbackConstants.NO_HAPTICS;
            case ACTIONS_REVEALED -> HapticFeedbackConstants.LONG_PRESS;
            case COMPLETED -> sdk >= 30 ? HapticFeedbackConstants.CONFIRM : HapticFeedbackConstants.NO_HAPTICS;
            case FAILED -> sdk >= 30 ? HapticFeedbackConstants.REJECT : HapticFeedbackConstants.NO_HAPTICS;
            // A request for input is neither a rejection nor a successful action.
            case NEEDS_YOU -> HapticFeedbackConstants.NO_HAPTICS;
        };
    }
}
