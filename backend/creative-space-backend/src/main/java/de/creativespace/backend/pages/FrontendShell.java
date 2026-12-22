package de.creativespace.backend.pages;

import de.creativespace.backend.config.AppProperties;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.time.Instant;

/**
 * Fetches the frontend's built index.html once and reuses it for a few minutes (#43): its hashed
 * asset filenames only change on a frontend redeploy, so a short cache avoids a round trip to the
 * frontend container on every single page view without risking a long-stale copy after one.
 */
@Component
class FrontendShell {

    private static final Duration CACHE_TTL = Duration.ofMinutes(5);
    private static final Duration TIMEOUT = Duration.ofSeconds(3);

    private final RestClient restClient;
    private final String url;

    private volatile String cached;
    private volatile Instant cachedAt = Instant.EPOCH;

    FrontendShell(AppProperties properties) {
        var factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(TIMEOUT);
        factory.setReadTimeout(TIMEOUT);
        this.restClient = RestClient.builder().requestFactory(factory).build();
        this.url = properties.getFrontendShellUrl() + "/index.html";
    }

    /** @return the cached or freshly-fetched shell, or null when the frontend has never been reachable (caller falls back) */
    String get() {
        String snapshot = cached;
        if (snapshot != null && Duration.between(cachedAt, Instant.now()).compareTo(CACHE_TTL) < 0) {
            return snapshot;
        }
        try {
            String fetched = restClient.get().uri(url).retrieve().body(String.class);
            if (fetched != null) {
                cached = fetched;
                cachedAt = Instant.now();
                return fetched;
            }
        } catch (RuntimeException e) {
            // frontend unreachable/slow this round - keep serving the stale copy if there is one, else fall back
        }
        return snapshot;
    }
}
