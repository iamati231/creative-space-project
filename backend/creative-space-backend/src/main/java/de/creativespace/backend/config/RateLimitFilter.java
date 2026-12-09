package de.creativespace.backend.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.github.benmanes.caffeine.cache.Ticker;
import de.creativespace.backend.common.ApiResponse;
import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import io.github.bucket4j.ConsumptionProbe;
import io.github.bucket4j.Refill;
import io.github.bucket4j.TimeMeter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.http.HttpStatus;
import org.springframework.security.web.util.matcher.IpAddressMatcher;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.LocaleResolver;

import java.io.IOException;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

@Component
public class RateLimitFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(RateLimitFilter.class);

    private static final long DEFAULT_MAX_CACHE_ENTRIES = 50_000;
    private static final Duration CACHE_ENTRY_TTL = Duration.ofMinutes(10);
    // How long a resolved trusted-proxy hostname's addresses are trusted before being looked up
    // again - long enough to not re-resolve on every request, short enough that the proxy
    // container being recreated with a new address is picked up without a backend restart.
    private static final Duration PROXY_RESOLUTION_TTL = Duration.ofSeconds(30);
    private static final Pattern IPV4_PATTERN = Pattern.compile(
            "^(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)(\\.(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)){3}$");
    // Character gate only - the actual IPv6 grammar (group count, per-group hex digits) is
    // checked structurally in isValidIpv6Literal() before InetAddress.getByName() ever sees the
    // string, so a non-literal (even one built entirely from these characters, e.g. a malformed
    // or truncated address) can never fall through to an actual DNS lookup.
    private static final Pattern IP_LITERAL_CHARS = Pattern.compile("^[0-9A-Fa-f:.]{1,45}$");

    // Bounded and access-expiring instead of a plain growing map: an entry idle for
    // CACHE_ENTRY_TTL is reclaimed, but every consumed request refreshes its own entry's access
    // time, so an actively-exhausted bucket never ages out on its own - a client can't force a
    // quota reset just by going idle for a moment. Size-based eviction (Caffeine's W-TinyLFU)
    // also favors frequently-used entries over cold ones, so cache pressure from unrelated keys
    // resists evicting a bucket that's actually under active use too.
    private final Cache<String, Bucket> cache;
    private final AppProperties.RateLimit limits;
    private final List<IpAddressMatcher> staticTrustedProxies;
    private final List<String> trustedProxyHostnames;
    // Single-entry, write-expiring cache for the resolved hostname addresses: Caffeine already
    // guarantees atomic, single-flight refresh on expiry (unlike a hand-rolled volatile+nanoTime
    // pair, where concurrent requests at the TTL boundary could each trigger their own redundant,
    // blocking DNS lookup).
    private final Cache<Boolean, Set<String>> trustedProxyAddressCache;
    private volatile Set<String> lastKnownGoodProxyAddresses = Set.of();
    private static final ObjectMapper objectMapper = new ObjectMapper();
    private final MessageSource messageSource;
    private final LocaleResolver localeResolver;
    // Drives bucket4j's own refill timing. Deliberately a separate clock from the Caffeine
    // `ticker` above (not reused) - the cache-expiry tests below depend on bucket4j staying on
    // the real clock while only the Caffeine cache's clock is faked; sharing one clock between
    // both would make a fast-forwarded cache-eviction test also fast-forward bucket refills.
    private final TimeMeter bucketTimeMeter;

    @Autowired
    public RateLimitFilter(AppProperties appProperties, MessageSource messageSource, LocaleResolver localeResolver) {
        this(appProperties, messageSource, localeResolver, Ticker.systemTicker(), DEFAULT_MAX_CACHE_ENTRIES, TimeMeter.SYSTEM_NANOTIME);
    }

    // Test-only convenience: resolves messages/locale the same way the real I18nConfig beans do
    // (same classpath bundle, same default locale), so existing tests exercise real translations
    // instead of a stub and don't need to change.
    RateLimitFilter(AppProperties appProperties) {
        this(appProperties, Ticker.systemTicker(), DEFAULT_MAX_CACHE_ENTRIES);
    }

    // Package-private: lets tests inject a virtual clock and a small cache bound to make
    // expiry/eviction deterministic and fast, without changing production behavior or defaults.
    RateLimitFilter(AppProperties appProperties, Ticker ticker, long maxCacheEntries) {
        this(appProperties, ticker, maxCacheEntries, TimeMeter.SYSTEM_NANOTIME);
    }

    // Test-only: additionally lets a test drive bucket4j's refill clock (see bucketTimeMeter
    // field) to assert Retry-After partway through a rate-limit window, without real sleeps.
    RateLimitFilter(AppProperties appProperties, Ticker ticker, long maxCacheEntries, TimeMeter bucketTimeMeter) {
        this(appProperties, I18nConfig.buildMessageSource(), I18nConfig.buildLocaleResolver(), ticker, maxCacheEntries, bucketTimeMeter);
    }

    private RateLimitFilter(AppProperties appProperties, MessageSource messageSource, LocaleResolver localeResolver,
                             Ticker ticker, long maxCacheEntries, TimeMeter bucketTimeMeter) {
        this.messageSource = messageSource;
        this.localeResolver = localeResolver;
        this.bucketTimeMeter = bucketTimeMeter;
        this.limits = appProperties.getRateLimit();
        requirePositive(limits.getPublicPerMinute(), "app.rate-limit.public-per-minute");
        requirePositive(limits.getContactPerMinute(), "app.rate-limit.contact-per-minute");
        requirePositive(limits.getLoginPerMinute(), "app.rate-limit.login-per-minute");

        // A trusted-proxies entry is either a literal IP/CIDR (matched directly) or a hostname -
        // typically the proxy's own Compose/k8s service name - resolved to its current address(es)
        // below, so trust is scoped to that one authorized proxy instead of its whole network pool.
        List<IpAddressMatcher> staticMatchers = new ArrayList<>();
        List<String> hostnames = new ArrayList<>();
        for (String entry : limits.getTrustedProxies()) {
            if (isLiteralIpOrCidr(entry)) {
                staticMatchers.add(new IpAddressMatcher(entry));
            } else {
                hostnames.add(entry);
            }
        }
        this.staticTrustedProxies = List.copyOf(staticMatchers);
        this.trustedProxyHostnames = List.copyOf(hostnames);

        this.cache = Caffeine.newBuilder()
                .maximumSize(maxCacheEntries)
                .expireAfterAccess(CACHE_ENTRY_TTL)
                .ticker(ticker)
                .build();
        this.trustedProxyAddressCache = Caffeine.newBuilder()
                .expireAfterWrite(PROXY_RESOLUTION_TTL)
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

            ConsumptionProbe probe = bucket.tryConsumeAndReturnRemaining(1);
            if (probe.isConsumed()) {
                filterChain.doFilter(request, response);
            } else {
                // Round up to whole seconds so a client never retries before the bucket actually refills.
                long retryAfterSeconds = Math.max(1,
                        (probe.getNanosToWaitForRefill() + 999_999_999) / 1_000_000_000);
                response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
                response.setHeader("Retry-After", String.valueOf(retryAfterSeconds));
                response.setContentType("application/json");
                Locale locale = localeResolver.resolveLocale(request);
                String message = messageSource.getMessage("api.error.rate_limit", null,
                        "Zu viele Anfragen. Bitte versuchen Sie es später erneut.", locale);
                response.getWriter().write(objectMapper.writeValueAsString(ApiResponse.error(message)));
            }
        } else {
            filterChain.doFilter(request, response);
        }
    }

    private boolean shouldRateLimit(String path) {
        return path.startsWith("/api/contact") ||
               path.startsWith("/api/auth/login") ||
               path.startsWith("/api/public") ||
               path.startsWith("/api/pages/");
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
        // X-Forwarded-For is client-supplied and trivially spoofable without a trusted reverse
        // proxy in front of this app; only trust it from a configured proxy address (see
        // AppProperties.RateLimit.trustedProxies), otherwise key on the directly-connecting peer.
        // Canonicalized so a dual-stack IPv4-mapped-IPv6 form of the same peer (e.g. "::ffff:10.0.0.1")
        // can't be used to mint a second bucket for what is really the same client - computed once
        // and reused below instead of re-parsing the same string twice.
        String canonical = canonicalize(remoteAddr);
        String peerKey = canonical != null ? canonical : remoteAddr;
        if (isTrustedProxy(peerKey)) {
            String forwarded = rightmostForwardedIp(request.getHeader("X-Forwarded-For"));
            if (forwarded != null) {
                return forwarded;
            }
        }
        return peerKey;
    }

    private boolean isTrustedProxy(String peerKey) {
        if (staticTrustedProxies.stream().anyMatch(proxy -> proxy.matches(peerKey))) {
            return true;
        }
        return !trustedProxyHostnames.isEmpty() && resolvedTrustedProxyAddresses().contains(peerKey);
    }

    private Set<String> resolvedTrustedProxyAddresses() {
        return trustedProxyAddressCache.get(Boolean.TRUE, key -> resolveHostnames());
    }

    private Set<String> resolveHostnames() {
        Set<String> addresses = new HashSet<>();
        for (String host : trustedProxyHostnames) {
            try {
                for (InetAddress address : InetAddress.getAllByName(host)) {
                    addresses.add(address.getHostAddress());
                }
            } catch (UnknownHostException e) {
                // Not resolvable right now (e.g. the proxy container hasn't started yet, or the
                // hostname is misconfigured) - log it so a persistent misconfiguration is visible
                // instead of silently and permanently leaving X-Forwarded-For untrusted, and keep
                // whatever was previously resolved rather than failing open or crashing the request.
                log.warn("Trusted proxy hostname '{}' did not resolve; X-Forwarded-For through it "
                        + "will not be trusted until it does", host);
            }
        }
        Set<String> result = addresses.isEmpty() ? lastKnownGoodProxyAddresses : addresses;
        lastKnownGoodProxyAddresses = result;
        return result;
    }

    private static boolean isLiteralIpOrCidr(String entry) {
        String addressPart = entry.contains("/") ? entry.substring(0, entry.indexOf('/')) : entry;
        return canonicalize(addressPart) != null;
    }

    // nginx (see frontend/nginx.conf) sets X-Forwarded-For to $proxy_add_x_forwarded_for, which
    // APPENDS the peer it actually observed as the last entry rather than replacing the header -
    // so the rightmost entry is the one hop nginx itself vouches for, while anything to its left
    // is client-supplied and must not be trusted.
    private static String rightmostForwardedIp(String forwardedFor) {
        if (forwardedFor == null || forwardedFor.isBlank()) {
            return null;
        }
        String[] hops = forwardedFor.split(",");
        String candidate = hops[hops.length - 1].trim();
        return canonicalize(candidate);
    }

    // Parses and normalizes an IPv4 or IPv6 literal to its canonical textual form, or returns null
    // for anything else (missing, malformed, oversized, or not actually a numeric address) - so an
    // invalid or garbled forwarding header always falls back safely to the direct peer address
    // instead of being half-trusted. Never attempts a DNS lookup: IPV4_PATTERN and
    // isValidIpv6Literal() validate full address grammar - not just a loose character/colon-count
    // heuristic - so InetAddress.getByName() is only ever reached with a string it will parse as a
    // literal; a bare hostname like "frontend", or any malformed/truncated address, is rejected
    // before that call.
    private static String canonicalize(String candidate) {
        if (candidate == null) {
            return null;
        }
        String trimmed = candidate.trim();
        if (trimmed.isEmpty() || !IP_LITERAL_CHARS.matcher(trimmed).matches()) {
            return null;
        }
        if (!IPV4_PATTERN.matcher(trimmed).matches() && !isValidIpv6Literal(trimmed)) {
            return null;
        }
        try {
            InetAddress parsed = InetAddress.getByName(trimmed);
            byte[] bytes = parsed.getAddress();
            // An IPv4-mapped IPv6 address (e.g. "::ffff:10.0.5.5", as dual-stack sockets can
            // report an IPv4 peer) is the *same* client as plain "10.0.5.5" - fold it down to the
            // IPv4 form so one peer can't be keyed into two independent buckets by its representation.
            if (bytes.length == 16 && isIpv4Mapped(bytes)) {
                byte[] v4 = {bytes[12], bytes[13], bytes[14], bytes[15]};
                return InetAddress.getByAddress(v4).getHostAddress();
            }
            return parsed.getHostAddress();
        } catch (UnknownHostException e) {
            return null;
        }
    }

    // Validates IPv6 textual-representation grammar (RFC 4291 §2.2) structurally - group count
    // and per-group hex-digit shape, with at most one "::" compression and an optional embedded
    // IPv4 tail - rather than a loose "has enough colons" heuristic. A string built only from hex
    // digits and colons but with the wrong group count (e.g. "aa:bb:cc:dd:ee:ff") is not a valid
    // IPv6 literal and must be rejected here, not left for InetAddress.getByName() to fall through
    // to a real hostname/DNS lookup on.
    private static boolean isValidIpv6Literal(String address) {
        int compression = address.indexOf("::");
        if (compression == -1) {
            String[] groups = address.split(":", -1);
            return groups.length == 8 && allGroupsValid(groups);
        }
        if (compression != address.lastIndexOf("::")) {
            return false; // at most one "::" compression is ever valid
        }
        String left = address.substring(0, compression);
        String right = address.substring(compression + 2);
        String[] leftGroups = left.isEmpty() ? new String[0] : left.split(":", -1);
        String[] rightGroups = right.isEmpty() ? new String[0] : right.split(":", -1);
        return leftGroups.length + rightGroups.length <= 7
                && allGroupsValid(leftGroups) && allGroupsValid(rightGroups);
    }

    private static boolean allGroupsValid(String[] groups) {
        for (int i = 0; i < groups.length; i++) {
            String group = groups[i];
            if (i == groups.length - 1 && group.contains(".")) {
                return IPV4_PATTERN.matcher(group).matches(); // an embedded IPv4 tail, e.g. "::ffff:10.0.5.5"
            }
            if (group.isEmpty() || group.length() > 4 || group.chars().anyMatch(c -> Character.digit(c, 16) < 0)) {
                return false;
            }
        }
        return true;
    }

    private static boolean isIpv4Mapped(byte[] address16) {
        for (int i = 0; i < 10; i++) {
            if (address16[i] != 0) {
                return false;
            }
        }
        return address16[10] == (byte) 0xFF && address16[11] == (byte) 0xFF;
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
                .withCustomTimePrecision(bucketTimeMeter)
                .build();
    }

    // Test-only seams: force async size-eviction bookkeeping to run synchronously, and expose the
    // live bucket count, so cache-bound/eviction tests can assert deterministically instead of
    // racing Caffeine's background maintenance.
    void forceCacheMaintenance() {
        cache.cleanUp();
    }

    long estimatedCacheSize() {
        return cache.estimatedSize();
    }

    boolean cacheContainsKey(String key) {
        return cache.asMap().containsKey(key);
    }
}
