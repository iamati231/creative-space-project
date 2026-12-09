package de.creativespace.backend.config;

import com.github.benmanes.caffeine.cache.Ticker;
import io.github.bucket4j.TimeMeter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.Test;

import java.io.PrintWriter;
import java.io.StringWriter;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class RateLimitFilterTest {

    private static AppProperties propertiesWith(int publicPerMinute, int contactPerMinute, int loginPerMinute) {
        AppProperties.RateLimit rateLimit = new AppProperties.RateLimit();
        rateLimit.setPublicPerMinute(publicPerMinute);
        rateLimit.setContactPerMinute(contactPerMinute);
        rateLimit.setLoginPerMinute(loginPerMinute);
        // A literal CIDR, not the real default ("frontend", a hostname): these tests must not
        // depend on DNS resolution of a Compose-only service name, and on trust semantics that
        // several tests below pin against explicit, fixed addresses.
        rateLimit.setTrustedProxies(java.util.List.of("172.16.0.0/12"));
        AppProperties appProperties = new AppProperties();
        appProperties.setRateLimit(rateLimit);
        return appProperties;
    }

    private static HttpServletRequest requestFor(String path, String ip) {
        HttpServletRequest request = mock(HttpServletRequest.class);
        when(request.getRequestURI()).thenReturn(path);
        when(request.getRemoteAddr()).thenReturn(ip);
        return request;
    }

    private static HttpServletRequest requestFor(String path, String ip, String forwardedFor) {
        HttpServletRequest request = requestFor(path, ip);
        when(request.getHeader("X-Forwarded-For")).thenReturn(forwardedFor);
        return request;
    }

    // AcceptHeaderLocaleResolver falls back to request.getLocale() once a non-null Accept-Language
    // header is seen - a plain mock doesn't parse headers itself, so both must be stubbed to
    // simulate what a real servlet container would already have resolved.
    private static HttpServletRequest requestWithLocale(String path, String ip, String acceptLanguage, java.util.Locale locale) {
        HttpServletRequest request = requestFor(path, ip);
        when(request.getHeader("Accept-Language")).thenReturn(acceptLanguage);
        when(request.getLocale()).thenReturn(locale);
        return request;
    }

    private static boolean allowed(RateLimitFilter filter, HttpServletRequest request) throws Exception {
        HttpServletResponse response = mock(HttpServletResponse.class);
        when(response.getWriter()).thenReturn(new PrintWriter(new StringWriter()));
        boolean[] passedThrough = {false};
        FilterChain chain = (req, res) -> passedThrough[0] = true;

        filter.doFilterInternal(request, response, chain);

        return passedThrough[0];
    }

    private static boolean allowed(RateLimitFilter filter, String path, String ip) throws Exception {
        return allowed(filter, requestFor(path, ip));
    }

    private static void exhaust(RateLimitFilter filter, String path, String ip, int allowed) throws Exception {
        for (int i = 0; i < allowed; i++) {
            HttpServletRequest request = requestFor(path, ip);
            HttpServletResponse response = mock(HttpServletResponse.class);
            FilterChain chain = mock(FilterChain.class);

            filter.doFilterInternal(request, response, chain);

            verify(chain, times(1)).doFilter(request, response);
        }
    }

    @Test
    void differentPublicPaths_fromSameIp_shareOneBucket() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(propertiesWith(30, 3, 5));
        String ip = "10.0.1.1";

        for (int i = 0; i < 29; i++) {
            assertTrue(allowed(filter, "/api/public/assets/file-" + i + ".png", ip),
                    "request " + i + " should still be within the shared public limit");
        }
        assertTrue(allowed(filter, "/api/public/translations/de", ip),
                "30th request, a different path, should still consume the shared bucket's last token");
        assertFalse(allowed(filter, "/api/public/assets/one-more.png", ip),
                "31st request, yet another distinct path, must be blocked - proves the bucket is shared, not per-path");
    }

    @Test
    void categories_stayIndependentPerIp() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(propertiesWith(30, 3, 5));
        String ip = "10.0.1.2";

        for (int i = 0; i < 3; i++) {
            assertTrue(allowed(filter, "/api/contact", ip));
        }
        assertFalse(allowed(filter, "/api/contact", ip), "contact limit (3) must now be exhausted");

        assertTrue(allowed(filter, "/api/auth/login", ip), "login has its own bucket, unaffected by contact");
        assertTrue(allowed(filter, "/api/public/settings", ip), "public has its own bucket, unaffected by contact");
    }

    @Test
    void differentIps_haveIndependentBuckets() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(propertiesWith(30, 3, 5));
        String ipA = "10.0.1.5";
        String ipB = "10.0.1.6";

        for (int i = 0; i < 30; i++) {
            assertTrue(allowed(filter, "/api/public/settings", ipA), "ipA request " + i + " should be within its own limit");
        }
        assertFalse(allowed(filter, "/api/public/settings", ipA), "ipA's bucket must now be exhausted");

        assertTrue(allowed(filter, "/api/public/settings", ipB), "ipB must have its own bucket, unaffected by ipA's usage");
    }

    @Test
    void untrustedPeer_xForwardedForIsIgnored() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(propertiesWith(30, 3, 5));
        // 10.0.x.x is outside the default trusted-proxy range (172.16.0.0/12): a client hitting
        // the backend directly (bypassing nginx) cannot steer its bucket key via this header.
        String directAddr = "10.0.9.9";

        for (int i = 0; i < 30; i++) {
            assertTrue(allowed(filter, requestFor("/api/public/settings", directAddr, "1.2.3." + i)),
                    "request " + i + " should be allowed");
        }
        assertFalse(allowed(filter, requestFor("/api/public/settings", directAddr, "1.2.3.99")),
                "a forged X-Forwarded-For from an untrusted peer must not grant a fresh bucket");
    }

    @Test
    void trustedProxy_keysByRightmostForwardedIp() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(propertiesWith(30, 3, 5));
        String nginxAddr = "172.20.0.5"; // inside the default trusted-proxy range 172.16.0.0/12

        for (int i = 0; i < 30; i++) {
            // the leftmost hop is client-supplied and varies every time; the rightmost is the one
            // nginx itself appended ($proxy_add_x_forwarded_for), so it must be what gets keyed on
            assertTrue(allowed(filter, requestFor("/api/public/settings", nginxAddr, "9.9.9." + i + ", 203.0.113.9")),
                    "request " + i + " should be allowed");
        }
        assertFalse(allowed(filter, requestFor("/api/public/settings", nginxAddr, "203.0.113.9")),
                "the real client (rightmost hop) must now be rate-limited despite the ever-changing forged prefix");
        assertTrue(allowed(filter, requestFor("/api/public/settings", nginxAddr, "203.0.113.50")),
                "a different real client behind the same proxy must have its own, unaffected bucket");
    }

    @Test
    void defaultLimits_allowExactlyThirtyPublicRequestsPerMinute() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(propertiesWith(30, 3, 5));
        exhaust(filter, "/api/public/settings", "10.0.0.1", 30);

        HttpServletRequest blocked = requestFor("/api/public/settings", "10.0.0.1");
        HttpServletResponse response = mock(HttpServletResponse.class);
        when(response.getWriter()).thenReturn(new PrintWriter(new StringWriter()));
        FilterChain chain = mock(FilterChain.class);

        filter.doFilterInternal(blocked, response, chain);

        verify(chain, never()).doFilter(blocked, response);
        verify(response).setStatus(429);
    }

    @Test
    void defaultLimits_allowExactlyThreeContactRequestsPerMinute() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(propertiesWith(30, 3, 5));
        exhaust(filter, "/api/contact", "10.0.0.2", 3);

        HttpServletRequest blocked = requestFor("/api/contact", "10.0.0.2");
        HttpServletResponse response = mock(HttpServletResponse.class);
        when(response.getWriter()).thenReturn(new PrintWriter(new StringWriter()));
        FilterChain chain = mock(FilterChain.class);

        filter.doFilterInternal(blocked, response, chain);

        verify(chain, never()).doFilter(blocked, response);
        verify(response).setStatus(429);
    }

    @Test
    void defaultLimits_allowExactlyFiveLoginRequestsPerMinute() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(propertiesWith(30, 3, 5));
        exhaust(filter, "/api/auth/login", "10.0.0.3", 5);

        HttpServletRequest blocked = requestFor("/api/auth/login", "10.0.0.3");
        HttpServletResponse response = mock(HttpServletResponse.class);
        when(response.getWriter()).thenReturn(new PrintWriter(new StringWriter()));
        FilterChain chain = mock(FilterChain.class);

        filter.doFilterInternal(blocked, response, chain);

        verify(chain, never()).doFilter(blocked, response);
        verify(response).setStatus(429);
    }

    @Test
    void customLimit_isRespectedInsteadOfDefault() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(propertiesWith(2, 3, 5));
        exhaust(filter, "/api/public/assets/logo.png", "10.0.0.4", 2);

        HttpServletRequest blocked = requestFor("/api/public/assets/logo.png", "10.0.0.4");
        HttpServletResponse response = mock(HttpServletResponse.class);
        when(response.getWriter()).thenReturn(new PrintWriter(new StringWriter()));
        FilterChain chain = mock(FilterChain.class);

        filter.doFilterInternal(blocked, response, chain);

        verify(chain, never()).doFilter(blocked, response);
    }

    @Test
    void blockedRequest_returnsApiResponseBodyWithRetryAfterHeader() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(propertiesWith(30, 3, 5));
        String ip = "10.0.1.4";

        exhaust(filter, "/api/contact", ip, 3);

        HttpServletRequest blocked = requestFor("/api/contact", ip);
        HttpServletResponse response = mock(HttpServletResponse.class);
        StringWriter body = new StringWriter();
        when(response.getWriter()).thenReturn(new PrintWriter(body));
        FilterChain chain = mock(FilterChain.class);

        filter.doFilterInternal(blocked, response, chain);

        verify(chain, never()).doFilter(blocked, response);
        verify(response).setStatus(429);
        verify(response).setContentType("application/json");
        // All three categories refill on a fixed 1-minute window (see createNewBucket), so a bucket
        // exhausted immediately after creation always has just under 60s left - rounded up to 60.
        verify(response).setHeader("Retry-After", "60");
        assertEquals("{\"success\":false,\"message\":\"Zu viele Anfragen. Bitte versuchen Sie es später erneut.\",\"data\":null}",
                body.toString());
    }

    @Test
    void blockedRequest_englishAcceptLanguage_returnsEnglishMessage() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(propertiesWith(30, 3, 5));
        String ip = "10.0.1.8";

        exhaust(filter, "/api/contact", ip, 3);

        HttpServletRequest blocked = requestWithLocale("/api/contact", ip, "en", java.util.Locale.ENGLISH);
        HttpServletResponse response = mock(HttpServletResponse.class);
        StringWriter body = new StringWriter();
        when(response.getWriter()).thenReturn(new PrintWriter(body));
        FilterChain chain = mock(FilterChain.class);

        filter.doFilterInternal(blocked, response, chain);

        verify(response).setStatus(429);
        verify(response).setContentType("application/json");
        verify(response).setHeader("Retry-After", "60");
        assertEquals("{\"success\":false,\"message\":\"Too many requests. Please try again later.\",\"data\":null}",
                body.toString());
    }

    @Test
    void blockedRequest_turkishAcceptLanguage_returnsTurkishMessage() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(propertiesWith(30, 3, 5));
        String ip = "10.0.1.9";

        exhaust(filter, "/api/contact", ip, 3);

        HttpServletRequest blocked = requestWithLocale("/api/contact", ip, "tr", new java.util.Locale("tr"));
        HttpServletResponse response = mock(HttpServletResponse.class);
        StringWriter body = new StringWriter();
        when(response.getWriter()).thenReturn(new PrintWriter(body));
        FilterChain chain = mock(FilterChain.class);

        filter.doFilterInternal(blocked, response, chain);

        verify(response).setStatus(429);
        verify(response).setContentType("application/json");
        verify(response).setHeader("Retry-After", "60");
        assertEquals("{\"success\":false,\"message\":\"Çok fazla istek. Lütfen daha sonra tekrar deneyin.\",\"data\":null}",
                body.toString());
    }

    @Test
    void blockedRequest_partialWindowElapsed_returnsRemainingRetryAfterNotFullWindow() throws Exception {
        FakeTimeMeter bucketClock = new FakeTimeMeter();
        RateLimitFilter filter = new RateLimitFilter(propertiesWith(30, 3, 5), Ticker.systemTicker(), 50_000, bucketClock);
        String ip = "10.0.1.10";

        exhaust(filter, "/api/contact", ip, 3);
        bucketClock.advance(Duration.ofSeconds(25)); // 25s into the fixed 60s window, not freshly created

        HttpServletRequest blocked = requestFor("/api/contact", ip);
        HttpServletResponse response = mock(HttpServletResponse.class);
        when(response.getWriter()).thenReturn(new PrintWriter(new StringWriter()));
        FilterChain chain = mock(FilterChain.class);

        filter.doFilterInternal(blocked, response, chain);

        verify(chain, never()).doFilter(blocked, response);
        verify(response).setHeader("Retry-After", "35");
    }

    @Test
    void nonRateLimitedPath_alwaysPassesThrough() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(propertiesWith(1, 1, 1));

        for (int i = 0; i < 10; i++) {
            HttpServletRequest request = requestFor("/api/admin/users", "10.0.0.6");
            HttpServletResponse response = mock(HttpServletResponse.class);
            FilterChain chain = mock(FilterChain.class);

            filter.doFilterInternal(request, response, chain);

            verify(chain, times(1)).doFilter(request, response);
        }
    }

    @Test
    void construction_rejectsNonPositivePublicLimit() {
        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> new RateLimitFilter(propertiesWith(0, 3, 5)));
        assertTrue(ex.getMessage().contains("app.rate-limit.public-per-minute"));
    }

    @Test
    void construction_rejectsNonPositiveContactLimit() {
        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> new RateLimitFilter(propertiesWith(30, -1, 5)));
        assertTrue(ex.getMessage().contains("app.rate-limit.contact-per-minute"));
    }

    @Test
    void construction_rejectsNonPositiveLoginLimit() {
        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> new RateLimitFilter(propertiesWith(30, 3, 0)));
        assertTrue(ex.getMessage().contains("app.rate-limit.login-per-minute"));
    }

    // ─── IPv6 + hostname trusted-proxy resolution ──────────────────────────────────────────

    private static AppProperties propertiesWith(int publicPerMinute, int contactPerMinute, int loginPerMinute,
                                                 List<String> trustedProxies) {
        AppProperties appProperties = propertiesWith(publicPerMinute, contactPerMinute, loginPerMinute);
        appProperties.getRateLimit().setTrustedProxies(trustedProxies);
        return appProperties;
    }

    @Test
    void ipv6TrustedProxy_keysByRightmostForwardedIp() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(
                propertiesWith(30, 3, 5, List.of("2001:db8::/32")));
        String nginxAddr = "2001:db8::5"; // inside the trusted IPv6 CIDR

        for (int i = 0; i < 30; i++) {
            assertTrue(allowed(filter, requestFor("/api/public/settings", nginxAddr, "9.9.9." + i + ", 2001:db8:1::9")),
                    "request " + i + " should be allowed");
        }
        assertFalse(allowed(filter, requestFor("/api/public/settings", nginxAddr, "2001:db8:1::9")),
                "the real IPv6 client (rightmost hop) must now be rate-limited");
        assertTrue(allowed(filter, requestFor("/api/public/settings", nginxAddr, "2001:db8:1::50")),
                "a different real IPv6 client behind the same proxy must have its own bucket");
    }

    @Test
    void ipv4MappedIpv6Peer_normalizesToSameBucketAsPlainIpv4() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(propertiesWith(30, 3, 5));

        for (int i = 0; i < 15; i++) {
            assertTrue(allowed(filter, "/api/public/settings", "10.0.5.5"));
        }
        for (int i = 0; i < 15; i++) {
            assertTrue(allowed(filter, "/api/public/settings", "::ffff:10.0.5.5"),
                    "request " + i + " via the IPv4-mapped-IPv6 form should still be allowed");
        }
        assertFalse(allowed(filter, "/api/public/settings", "10.0.5.5"),
                "both forms of the same address must share one bucket, now exhausted");
        assertFalse(allowed(filter, "/api/public/settings", "::ffff:10.0.5.5"),
                "the IPv4-mapped-IPv6 form must not grant a second, independent bucket");
    }

    @Test
    void malformedForwardedFor_fallsBackToDirectPeerSafely() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(propertiesWith(30, 3, 5));
        String nginxAddr = "172.20.0.9";

        for (int i = 0; i < 30; i++) {
            assertTrue(allowed(filter, requestFor("/api/public/settings", nginxAddr, "not-an-ip, also garbage")),
                    "request " + i + " should fall back to the (shared) direct-peer bucket and be allowed");
        }
        assertFalse(allowed(filter, requestFor("/api/public/settings", nginxAddr, "<script>evil</script>")),
                "an unparseable header must never bypass the limit - it must fall back to the same peer bucket");
    }

    @Test
    void colonHeavyButInvalidIpv6Shape_rejectedNotTreatedAsLiteral() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(propertiesWith(30, 3, 5));
        String nginxAddr = "172.20.0.9";

        for (int i = 0; i < 30; i++) {
            assertTrue(allowed(filter, requestFor("/api/public/settings", nginxAddr, "aa:bb:cc:dd:ee:ff")),
                    "request " + i + " should fall back to the (shared) direct-peer bucket and be allowed");
        }
        assertFalse(allowed(filter, requestFor("/api/public/settings", nginxAddr, "aa:bb:cc:dd:ee:ff")),
                "a string with IP-literal characters but the wrong IPv6 group count must never be "
                        + "treated as a valid literal, let alone reach a real hostname/DNS lookup");
    }

    @Test
    void trustedProxyHostname_resolvesAndIsTrusted() throws Exception {
        // "localhost" always resolves without any Docker/network dependency, so this exercises the
        // real hostname-resolution path (used in production for the "frontend" service name)
        // deterministically in a plain unit test.
        RateLimitFilter filter = new RateLimitFilter(propertiesWith(2, 3, 5, List.of("localhost")));
        String loopback = "127.0.0.1"; // constant peer address throughout - this is what every
        // request below would collapse onto if the hostname proxy weren't actually trusted

        // Two different real clients behind the one trusted (loopback-resolved) proxy,
        // distinguished only by their X-Forwarded-For rightmost hop: if hostname-based trust
        // were broken, both would share the single remoteAddr-keyed bucket below instead of
        // getting independent ones keyed by their own XFF value.
        assertTrue(allowed(filter, requestFor("/api/public/settings", loopback, "203.0.113.9")));
        assertTrue(allowed(filter, requestFor("/api/public/settings", loopback, "203.0.113.9")));
        assertFalse(allowed(filter, requestFor("/api/public/settings", loopback, "203.0.113.9")),
                "client A's bucket (limit 2) must now be exhausted");

        assertTrue(allowed(filter, requestFor("/api/public/settings", loopback, "198.51.100.9")),
                "a different real client behind the same trusted proxy must have its own, independent bucket");
    }

    @Test
    void unresolvableTrustedProxyHostname_failsSafeNotOpen() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(
                propertiesWith(30, 3, 5, List.of("this-host-does-not-exist.invalid")));
        String someAddr = "10.0.9.9";

        for (int i = 0; i < 30; i++) {
            assertTrue(allowed(filter, requestFor("/api/public/settings", someAddr, "1.2.3." + i)),
                    "request " + i + " should be allowed via the direct-peer bucket");
        }
        assertFalse(allowed(filter, requestFor("/api/public/settings", someAddr, "9.9.9.9")),
                "an unresolvable proxy hostname must never be treated as trusted");
    }

    // ─── Deterministic cache bound / expiry / eviction ─────────────────────────────────────

    /** A manually-advanced clock so expiry tests don't depend on wall-clock sleeps. */
    private static final class FakeTicker implements Ticker {
        private final AtomicLong nanos = new AtomicLong();

        @Override
        public long read() {
            return nanos.get();
        }

        void advance(Duration duration) {
            nanos.addAndGet(duration.toNanos());
        }
    }

    /** A manually-advanced bucket4j clock - separate from FakeTicker, see bucketTimeMeter field. */
    private static final class FakeTimeMeter implements TimeMeter {
        private final AtomicLong nanos = new AtomicLong();

        @Override
        public long currentTimeNanos() {
            return nanos.get();
        }

        @Override
        public boolean isWallClockBased() {
            return false;
        }

        void advance(Duration duration) {
            nanos.addAndGet(duration.toNanos());
        }
    }

    @Test
    void cacheSize_staysBoundedByConfiguredMaximum() throws Exception {
        long maxEntries = 3;
        RateLimitFilter filter = new RateLimitFilter(propertiesWith(30, 3, 5), Ticker.systemTicker(), maxEntries);

        for (int i = 0; i < 10; i++) {
            allowed(filter, "/api/public/settings", "10.1.0." + i);
        }
        filter.forceCacheMaintenance();

        assertTrue(filter.estimatedCacheSize() <= maxEntries,
                "cache must not grow past its configured bound regardless of key cardinality");
    }

    @Test
    void idleBucket_expiresAfterConfiguredTtlAndResets() throws Exception {
        FakeTicker ticker = new FakeTicker();
        RateLimitFilter filter = new RateLimitFilter(propertiesWith(2, 3, 5), ticker, 50_000);
        String ip = "10.2.0.1";

        assertTrue(allowed(filter, "/api/public/settings", ip));
        assertTrue(allowed(filter, "/api/public/settings", ip));
        assertFalse(allowed(filter, "/api/public/settings", ip), "limit of 2 must now be exhausted");

        ticker.advance(Duration.ofMinutes(11)); // past the 10-minute expireAfterAccess TTL
        filter.forceCacheMaintenance();

        assertTrue(allowed(filter, "/api/public/settings", ip),
                "after the idle TTL elapses with no activity, the bucket must be evicted and start fresh");
    }

    @Test
    void activeBucket_neverExpiresAcrossTtlWindowWhileInUse() throws Exception {
        FakeTicker ticker = new FakeTicker();
        RateLimitFilter filter = new RateLimitFilter(propertiesWith(3, 3, 5), ticker, 50_000);
        String ip = "10.2.0.2";

        assertTrue(allowed(filter, "/api/public/settings", ip));
        assertTrue(allowed(filter, "/api/public/settings", ip));
        assertTrue(allowed(filter, "/api/public/settings", ip));
        assertFalse(allowed(filter, "/api/public/settings", ip), "limit of 3 must now be exhausted");

        // Keep touching the same bucket across a total elapsed time well past the TTL, in steps
        // each shorter than it - access-based expiry must never let this exhausted bucket reset.
        for (int i = 0; i < 20; i++) {
            ticker.advance(Duration.ofMinutes(1));
            assertFalse(allowed(filter, "/api/public/settings", ip),
                    "an actively-polled bucket must stay exhausted, not reset just because wall-clock time passed");
        }
    }

    @Test
    void sizeEviction_prefersFrequentlyUsedBucketOverColdOneOffEntries() throws Exception {
        long maxEntries = 50;
        RateLimitFilter filter = new RateLimitFilter(propertiesWith(1_000_000, 3, 5), Ticker.systemTicker(), maxEntries);
        String hotIp = "10.3.0.1";
        String hotKey = hotIp + ":public";

        for (int i = 0; i < 500; i++) {
            allowed(filter, "/api/public/settings", hotIp);
            if (i % 10 == 0) {
                allowed(filter, "/api/public/other-" + i, "10.4." + (i / 256) + "." + (i % 256));
            }
        }
        filter.forceCacheMaintenance();

        assertTrue(filter.cacheContainsKey(hotKey),
                "a frequently-accessed bucket must survive size-based eviction despite heavy cold-key pressure");
        assertTrue(filter.estimatedCacheSize() <= maxEntries, "cache must still respect its size bound");
    }
}
