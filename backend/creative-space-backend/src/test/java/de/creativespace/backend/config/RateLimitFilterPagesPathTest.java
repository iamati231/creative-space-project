package de.creativespace.backend.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.Test;

import java.io.PrintWriter;
import java.io.StringWriter;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** The anonymous page endpoint (Issue #32) is throttled like the other public endpoints. */
class RateLimitFilterPagesPathTest {

    private static RateLimitFilter filterWithPublicLimit(int publicPerMinute) {
        AppProperties.RateLimit rateLimit = new AppProperties.RateLimit();
        rateLimit.setPublicPerMinute(publicPerMinute);
        rateLimit.setContactPerMinute(100);
        rateLimit.setLoginPerMinute(100);
        rateLimit.setTrustedProxies(List.of("172.16.0.0/12"));
        AppProperties appProperties = new AppProperties();
        appProperties.setRateLimit(rateLimit);
        return new RateLimitFilter(appProperties);
    }

    private static boolean allowed(RateLimitFilter filter, String path, String ip) throws Exception {
        HttpServletRequest request = mock(HttpServletRequest.class);
        when(request.getRequestURI()).thenReturn(path);
        when(request.getRemoteAddr()).thenReturn(ip);
        HttpServletResponse response = mock(HttpServletResponse.class);
        when(response.getWriter()).thenReturn(new PrintWriter(new StringWriter()));
        boolean[] passedThrough = {false};
        FilterChain chain = (req, res) -> passedThrough[0] = true;

        filter.doFilterInternal(request, response, chain);

        return passedThrough[0];
    }

    @Test
    void publicPagePath_isLimited_andSharesTheBucketWithOtherPublicPaths() throws Exception {
        RateLimitFilter filter = filterWithPublicLimit(3);
        String ip = "10.0.2.1";

        assertTrue(allowed(filter, "/api/pages/about", ip));
        assertTrue(allowed(filter, "/api/pages/contact", ip));
        assertTrue(allowed(filter, "/api/public/settings", ip));
        assertFalse(allowed(filter, "/api/pages/anything-else", ip),
                "the 4th request - on yet another path - must hit the shared public limit");
    }

    @Test
    void adminPagesPath_isNotRateLimitedAsPublic() throws Exception {
        RateLimitFilter filter = filterWithPublicLimit(1);
        String ip = "10.0.2.2";

        for (int i = 0; i < 5; i++) {
            assertTrue(allowed(filter, "/api/admin/pages", ip), "authenticated admin traffic stays unthrottled");
        }
    }
}
