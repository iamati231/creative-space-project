package de.creativespace.backend.config;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

// Unlike RateLimitFilterTest (which always passes explicit values to isolate filter behavior
// from configuration), this asserts the actual unconfigured defaults - so a change to those
// defaults is caught here instead of silently passing every filter test that overrides them.
class AppPropertiesTest {

    @Test
    void rateLimit_defaultsMatchProductionValues() {
        AppProperties.RateLimit defaults = new AppProperties().getRateLimit();

        assertEquals(60, defaults.getPublicPerMinute());
        assertEquals(3, defaults.getContactPerMinute());
        assertEquals(5, defaults.getLoginPerMinute());
        assertEquals(java.util.List.of("172.16.0.0/12"), defaults.getTrustedProxies());
    }
}
