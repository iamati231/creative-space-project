package de.creativespace.backend.config;

import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import io.github.bucket4j.Refill;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class RateLimitFilter extends OncePerRequestFilter {

    private final Map<String, Bucket> cache = new ConcurrentHashMap<>();
    private final AppProperties.RateLimit limits;

    public RateLimitFilter(AppProperties appProperties) {
        this.limits = appProperties.getRateLimit();
        requirePositive(limits.getPublicPerMinute(), "app.rate-limit.public-per-minute");
        requirePositive(limits.getContactPerMinute(), "app.rate-limit.contact-per-minute");
        requirePositive(limits.getLoginPerMinute(), "app.rate-limit.login-per-minute");
    }

    private static void requirePositive(int perMinute, String property) {
        if (perMinute <= 0) {
            throw new IllegalArgumentException(property + " must be positive, but was " + perMinute);
        }
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                     HttpServletResponse response,
                                     FilterChain filterChain) throws ServletException, IOException {

        String path = request.getRequestURI();

        // Rate Limiting nur für öffentliche Endpunkte
        if (shouldRateLimit(path)) {
            String key = getClientKey(request, path);
            Bucket bucket = resolveBucket(key, path);

            if (bucket.tryConsume(1)) {
                filterChain.doFilter(request, response);
            } else {
                response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
                response.setContentType("application/json");
                response.getWriter().write("{\"error\":\"Too many requests. Please try again later.\"}");
            }
        } else {
            filterChain.doFilter(request, response);
        }
    }

    private boolean shouldRateLimit(String path) {
        return path.startsWith("/api/contact") ||
               path.startsWith("/api/auth/login") ||
               path.startsWith("/api/public");
    }

    private String getClientKey(HttpServletRequest request, String path) {
        String ip = getClientIP(request);
        return ip + ":" + bucketCategory(path);
    }

    // Keys the cache by rate-limit category, not the literal path: /api/public/** includes
    // endpoints with attacker-controlled path segments (asset filenames, language codes), and
    // keying on the full path let one client mint unbounded cache entries - and dodge the limit
    // entirely - just by varying that segment.
    private String bucketCategory(String path) {
        if (path.startsWith("/api/contact")) {
            return "contact";
        } else if (path.startsWith("/api/auth/login")) {
            return "login";
        } else {
            return "public";
        }
    }

    private String getClientIP(HttpServletRequest request) {
        // X-Forwarded-For is client-supplied and trivially spoofable without a trusted
        // reverse proxy in front of this app; using it here let rate limits be bypassed.
        return request.getRemoteAddr();
    }

    private Bucket resolveBucket(String key, String path) {
        return cache.computeIfAbsent(key, k -> createNewBucket(path));
    }

    private Bucket createNewBucket(String path) {
        Bandwidth limit;

        if (path.startsWith("/api/contact")) {
            // Kontaktformular
            int perMinute = limits.getContactPerMinute();
            limit = Bandwidth.classic(perMinute, Refill.intervally(perMinute, Duration.ofMinutes(1)));
        } else if (path.startsWith("/api/auth/login")) {
            // Login-Versuche
            int perMinute = limits.getLoginPerMinute();
            limit = Bandwidth.classic(perMinute, Refill.intervally(perMinute, Duration.ofMinutes(1)));
        } else {
            // Andere öffentliche Endpunkte
            int perMinute = limits.getPublicPerMinute();
            limit = Bandwidth.classic(perMinute, Refill.intervally(perMinute, Duration.ofMinutes(1)));
        }

        return Bucket.builder()
                .addLimit(limit)
                .build();
    }
}
