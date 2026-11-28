package com.example.gasmonitor;

import com.example.gasmonitor.util.Event;
import com.example.gasmonitor.util.GasLevelFormatter;

import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

public class ExampleUnitTest {
    @Test
    public void event_deliversContentOnce() {
        Event<String> event = new Event<>("Leak alert");
        assertEquals("Leak alert", event.getContentIfNotHandled());
        assertNull(event.getContentIfNotHandled());
        assertEquals("Leak alert", event.peekContent());
    }

    @Test
    public void gasLevelFormatter_classifiesSeveritiesAndProgress() {
        assertEquals(GasLevelFormatter.Severity.NORMAL, GasLevelFormatter.getSeverity(120));
        assertEquals("Safe", GasLevelFormatter.getSeverityLabel(499.9));

        assertEquals(GasLevelFormatter.Severity.MODERATE, GasLevelFormatter.getSeverity(500));
        assertEquals("Moderate", GasLevelFormatter.getSeverityLabel(750));

        assertEquals(GasLevelFormatter.Severity.HIGH, GasLevelFormatter.getSeverity(1000));
        assertEquals("High Risk", GasLevelFormatter.getSeverityLabel(1450));

        assertEquals(0, GasLevelFormatter.getGaugeProgress(-10));
        assertEquals(50, GasLevelFormatter.getGaugeProgress(600));
        assertEquals(100, GasLevelFormatter.getGaugeProgress(1800));
    }
}
