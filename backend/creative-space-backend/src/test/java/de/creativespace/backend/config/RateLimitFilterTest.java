package de.creativespace.backend.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.Test;

import java.io.PrintWriter;
import java.io.StringWriter;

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
    void blockedRequest_returnsJsonErrorBody() throws Exception {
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
        assertEquals("{\"error\":\"Too many requests. Please try again later.\"}", body.toString());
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
}
