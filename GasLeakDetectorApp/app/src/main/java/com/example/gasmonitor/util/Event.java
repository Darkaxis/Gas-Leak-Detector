package com.example.gasmonitor.util;

import androidx.annotation.Nullable;

/**
 * Wrapper for one-shot LiveData events (toasts, dialogs, navigation) so observers
 * don't re-consume stale events on configuration changes.
 */
public class Event<T> {
    private final T content;
    private boolean hasBeenHandled = false;

    public Event(T content) {
        this.content = content;
    }

    @Nullable
    public T getContentIfNotHandled() {
        if (hasBeenHandled) {
            return null;
        }
        hasBeenHandled = true;
        return content;
    }

    public T peekContent() {
        return content;
    }
}
