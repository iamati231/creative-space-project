package de.creativespace.backend.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.Test;

import java.io.PrintWriter;
import java.io.StringWriter;

import static org.junit.jupiter.api.Assertions.assertEquals;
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
        RateLimitFilter filter = new RateLimitFilter(propertiesWith(1, 3, 5));
        exhaust(filter, "/api/public/settings", "10.0.0.5", 1);

        HttpServletRequest blocked = requestFor("/api/public/settings", "10.0.0.5");
        HttpServletResponse response = mock(HttpServletResponse.class);
        StringWriter body = new StringWriter();
        when(response.getWriter()).thenReturn(new PrintWriter(body));
        FilterChain chain = mock(FilterChain.class);

        filter.doFilterInternal(blocked, response, chain);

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
