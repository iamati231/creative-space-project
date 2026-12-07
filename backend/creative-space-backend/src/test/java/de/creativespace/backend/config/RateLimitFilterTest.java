package de.creativespace.backend.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.Test;

import java.io.PrintWriter;
import java.io.StringWriter;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class RateLimitFilterTest {

    private static HttpServletRequest requestFor(String path, String ip) {
        HttpServletRequest request = mock(HttpServletRequest.class);
        when(request.getRequestURI()).thenReturn(path);
        when(request.getRemoteAddr()).thenReturn(ip);
        return request;
    }

    private static boolean allowed(RateLimitFilter filter, String path, String ip) throws Exception {
        HttpServletRequest request = requestFor(path, ip);
        HttpServletResponse response = mock(HttpServletResponse.class);
        when(response.getWriter()).thenReturn(new PrintWriter(new StringWriter()));
        boolean[] passedThrough = {false};
        FilterChain chain = (req, res) -> passedThrough[0] = true;

        filter.doFilterInternal(request, response, chain);

        return passedThrough[0];
    }

    @Test
    void differentPublicPaths_fromSameIp_shareOneBucket() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(30);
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
        RateLimitFilter filter = new RateLimitFilter(30);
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
        RateLimitFilter filter = new RateLimitFilter(30);
        String ipA = "10.0.1.5";
        String ipB = "10.0.1.6";

        for (int i = 0; i < 30; i++) {
            assertTrue(allowed(filter, "/api/public/settings", ipA), "ipA request " + i + " should be within its own limit");
        }
        assertFalse(allowed(filter, "/api/public/settings", ipA), "ipA's bucket must now be exhausted");

        assertTrue(allowed(filter, "/api/public/settings", ipB), "ipB must have its own bucket, unaffected by ipA's usage");
    }

    @Test
    void nonRateLimitedPath_alwaysPassesThrough() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(30);
        String ip = "10.0.1.3";

        for (int i = 0; i < 40; i++) {
            assertTrue(allowed(filter, "/api/admin/users", ip));
        }
    }

    @Test
    void blockedRequest_returnsJsonErrorBody() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(30);
        String ip = "10.0.1.4";

        for (int i = 0; i < 3; i++) {
            allowed(filter, "/api/contact", ip);
        }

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
}
