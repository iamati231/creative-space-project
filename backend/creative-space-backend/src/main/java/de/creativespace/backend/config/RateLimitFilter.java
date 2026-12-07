package de.creativespace.backend.config;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import io.github.bucket4j.Refill;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.security.web.util.matcher.IpAddressMatcher;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Duration;
import java.util.List;
import java.util.regex.Pattern;

@Component
public class RateLimitFilter extends OncePerRequestFilter {

    private static final long MAX_CACHE_ENTRIES = 50_000;
    private static final Duration CACHE_ENTRY_TTL = Duration.ofMinutes(10);
    private static final Pattern IPV4_PATTERN = Pattern.compile(
            "^(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)(\\.(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)){3}$");

    // Bounded and access-expiring instead of a plain growing map: an entry idle for
    // CACHE_ENTRY_TTL is reclaimed, but every consumed request refreshes its own entry's access
    // time, so an actively-exhausted bucket never ages out on its own - a client can't force a
    // quota reset just by going idle for a moment. Size-based eviction (Caffeine's W-TinyLFU)
    // also favors frequently-used entries over cold ones, so cache pressure from unrelated keys
    // resists evicting a bucket that's actually under active use too.
    private final Cache<String, Bucket> cache;
    private final AppProperties.RateLimit limits;
    private final List<IpAddressMatcher> trustedProxies;

    public RateLimitFilter(AppProperties appProperties) {
        this.limits = appProperties.getRateLimit();
        requirePositive(limits.getPublicPerMinute(), "app.rate-limit.public-per-minute");
        requirePositive(limits.getContactPerMinute(), "app.rate-limit.contact-per-minute");
        requirePositive(limits.getLoginPerMinute(), "app.rate-limit.login-per-minute");
        this.trustedProxies = limits.getTrustedProxies().stream().map(IpAddressMatcher::new).toList();
        this.cache = Caffeine.newBuilder()
                .maximumSize(MAX_CACHE_ENTRIES)
                .expireAfterAccess(CACHE_ENTRY_TTL)
                .build();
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
        String remoteAddr = request.getRemoteAddr();
        if (isTrustedProxy(remoteAddr)) {
            String forwarded = rightmostForwardedIp(request.getHeader("X-Forwarded-For"));
            if (forwarded != null) {
                return forwarded;
            }
        }
        // X-Forwarded-For is client-supplied and trivially spoofable without a trusted reverse
        // proxy in front of this app; only trust it from a configured proxy address (see
        // AppProperties.RateLimit.trustedProxies), otherwise key on the directly-connecting peer.
        return remoteAddr;
    }

    private boolean isTrustedProxy(String remoteAddr) {
        return trustedProxies.stream().anyMatch(proxy -> proxy.matches(remoteAddr));
    }

    // nginx (see frontend/nginx.conf) sets X-Forwarded-For to $proxy_add_x_forwarded_for, which
    // APPENDS the peer it actually observed as the last entry rather than replacing the header -
    // so the rightmost entry is the one hop nginx itself vouches for, while anything to its left
    // is client-supplied and must not be trusted. Only IPv4 is recognized: this deployment's
    // Docker bridge network and nginx config are IPv4-only.
    private static String rightmostForwardedIp(String forwardedFor) {
        if (forwardedFor == null || forwardedFor.isBlank()) {
            return null;
        }
        String[] hops = forwardedFor.split(",");
        String candidate = hops[hops.length - 1].trim();
        return IPV4_PATTERN.matcher(candidate).matches() ? candidate : null;
    }

    private Bucket resolveBucket(String key, String path) {
        return cache.get(key, k -> createNewBucket(path));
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
