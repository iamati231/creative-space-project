package de.creativespace.backend.config;

import de.creativespace.backend.AbstractIntegrationTest;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.testcontainers.Testcontainers;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.images.builder.Transferable;
import org.testcontainers.utility.DockerImageName;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;

/**
 * Exercises the project's real nginx config in front of a live backend, instead of only
 * unit-testing RateLimitFilter's IP-resolution logic in isolation: proves that production rate
 * limits - not the CI override - are what's enforced through this exact proxy topology, and that
 * X-Forwarded-For spoofing can't be used to dodge a bucket.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class RateLimitNginxTopologyIntegrationTest extends AbstractIntegrationTest {

    @LocalServerPort
    private int backendPort;

    @Autowired
    private AppProperties appProperties;

    private GenericContainer<?> nginx;
    private HttpClient httpClient;

    @BeforeAll
    void startNginx() throws IOException {
        Testcontainers.exposeHostPorts(backendPort);

        // Reuses the project's real nginx config verbatim, only retargeting proxy_pass from the
        // Docker-Compose service name ("backend") to this test's dynamically-bound backend port -
        // so a change to the real file's other directives (headers, caching, ...) is picked up
        // here automatically instead of drifting out of sync with a hand-maintained copy.
        // Assumes Maven's conventional working directory (this module's root).
        String realConfig = Files.readString(Path.of("../../frontend/nginx.conf"), StandardCharsets.UTF_8);
        String testConfig = realConfig.replace(
                "http://backend:8080/", "http://host.testcontainers.internal:" + backendPort + "/");

        nginx = new GenericContainer<>(DockerImageName.parse("nginx:alpine"))
                .withExposedPorts(80)
                .withCopyToContainer(Transferable.of(testConfig), "/etc/nginx/conf.d/default.conf")
                .waitingFor(Wait.forListeningPort());
        nginx.start();

        httpClient = HttpClient.newHttpClient();
    }

    @AfterAll
    void stopNginx() {
        if (nginx != null) {
            nginx.stop();
        }
    }

    private int statusThroughNginx(String path, String forwardedFor) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder()
                .uri(URI.create("http://" + nginx.getHost() + ":" + nginx.getMappedPort(80) + path))
                .timeout(Duration.ofSeconds(5))
                .GET();
        if (forwardedFor != null) {
            builder.header("X-Forwarded-For", forwardedFor);
        }
        return httpClient.send(builder.build(), HttpResponse.BodyHandlers.discarding()).statusCode();
    }

    @Test
    void productionLimit_notTheCiOverride_isEnforcedThroughRealNginx() throws Exception {
        int configuredLimit = appProperties.getRateLimit().getPublicPerMinute();
        assertEquals(60, configuredLimit,
                "this test must run against the real production default (application.properties), not an override");
        assertNotEquals(1000, configuredLimit,
                "the CI-only override (docker-compose.ci.yml) must never leak into this test's context");

        for (int i = 0; i < configuredLimit; i++) {
            assertNotEquals(429, statusThroughNginx("/api/public/settings", null),
                    "request " + i + " through nginx should still be within the production limit");
        }

        assertEquals(429, statusThroughNginx("/api/public/settings", null),
                "the request past the real production limit must be rejected, even routed through nginx");
    }

    @Test
    void nginx_rejectsForwardedForSpoofing_acrossVaryingPrefixes() throws Exception {
        int loginLimit = appProperties.getRateLimit().getLoginPerMinute();

        for (int i = 0; i < loginLimit; i++) {
            // Every request claims a different fake leftmost IP; nginx appends the real, constant
            // peer address as the rightmost hop ($proxy_add_x_forwarded_for), which is what the
            // backend must actually key its bucket on.
            assertNotEquals(429, statusThroughNginx("/api/auth/login", "203.0." + i + ".1"),
                    "request " + i + " should still be within the login limit");
        }

        assertEquals(429, statusThroughNginx("/api/auth/login", "203.0.99.1"),
                "varying the forged X-Forwarded-For prefix must not grant a fresh bucket");
    }
}
