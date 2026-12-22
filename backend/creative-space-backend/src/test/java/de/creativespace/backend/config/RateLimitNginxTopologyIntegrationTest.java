package de.creativespace.backend.config;

import de.creativespace.backend.AbstractIntegrationTest;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.Testcontainers;
import org.testcontainers.containers.Container;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.Network;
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
import java.util.ArrayList;
import java.util.List;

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

    private final Network nginxNetwork = Network.newNetwork();
    private GenericContainer<?> nginx;
    private HttpClient httpClient;

    @DynamicPropertySource
    static void overrideTrustedProxiesForThisTestsTopology(DynamicPropertyRegistry registry) {
        // Production trusts the "frontend" Compose service hostname (see AppProperties), but here
        // nginx proxies to the backend via Testcontainers.exposeHostPorts(), whose host-port tunnel
        // presents the backend with remoteAddr=127.0.0.1 for every request regardless of which
        // Docker-network peer originally called nginx (confirmed via diagnostic logging against a
        // real CI run) - not a Docker bridge address, as this override previously assumed. Override
        // trust to match this test's actual topology. The hostname-resolution mechanism itself is
        // already covered by RateLimitFilterTest's trustedProxyHostname_resolvesAndIsTrusted.
        registry.add("app.rate-limit.trusted-proxies", () -> "127.0.0.1/32");
    }

    @BeforeAll
    void startNginx() throws IOException {
        Testcontainers.exposeHostPorts(backendPort);

        // Reuses the project's real nginx config verbatim, only retargeting proxy_pass from the
        // Docker-Compose service name ("backend") to this test's dynamically-bound backend port -
        // so a change to the real file's other directives (headers, caching, ...) is picked up
        // here automatically instead of drifting out of sync with a hand-maintained copy.
        // Assumes Maven's conventional working directory (this module's root).
        String realConfig = Files.readString(Path.of("../../frontend/nginx.conf"), StandardCharsets.UTF_8);
        // Replace both "http://backend:8080/" (proxy_pass with path, e.g. /api/) and
        // "http://backend:8080;" (proxy_pass without path, e.g. the slug location block).
        String testConfig = realConfig
                .replace("http://backend:8080/", "http://host.testcontainers.internal:" + backendPort + "/")
                .replace("http://backend:8080;", "http://host.testcontainers.internal:" + backendPort + ";");

        nginx = new GenericContainer<>(DockerImageName.parse("nginx:alpine"))
                .withNetwork(nginxNetwork)
                .withNetworkAliases("nginx")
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
        nginxNetwork.close();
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

    /** Runs curl inside a container on nginx's own network, reaching it by container-internal
     *  hostname - a genuinely different real peer from nginx's point of view, not just a
     *  spoofed header on the same connection as the test's own HttpClient. Submits a real,
     *  properly-supported POST (ContactController only accepts multipart/form-data POST) so the
     *  returned status is a meaningful 200/429, not a routing-level 404/405 that a bare GET would
     *  trigger - the backend's generic exception handler would map that to 500 (see #65), which
     *  would be indistinguishable here from an actual rate-limiting failure. */
    private static String statusViaContainer(GenericContainer<?> client, String forwardedFor) throws Exception {
        List<String> command = new ArrayList<>(List.of("curl", "-s", "-o", "/dev/null", "-w", "%{http_code}",
                "-X", "POST", "-F", "name=Test", "-F", "email=test@example.com", "-F", "message=Test message"));
        if (forwardedFor != null) {
            command.add("-H");
            command.add("X-Forwarded-For: " + forwardedFor);
        }
        command.add("http://nginx/api/contact");
        Container.ExecResult result = client.execInContainer(command.toArray(new String[0]));
        return result.getStdout().trim();
    }

    private GenericContainer<?> newCurlPeer() {
        return new GenericContainer<>(DockerImageName.parse("curlimages/curl:latest"))
                .withNetwork(nginxNetwork)
                .withCreateContainerCmdModifier(cmd -> cmd.withEntrypoint("sleep").withCmd("infinity"));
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

    @Test
    void twoRealClients_throughNginx_getIndependentBucketsAndIgnoreSpoofedPrefixes() throws Exception {
        int contactLimit = appProperties.getRateLimit().getContactPerMinute();

        // Both "clients" here are genuinely distinct network peers reaching nginx the same way
        // (container-to-container on its own network) - Docker guarantees each container its own
        // address on a network.
        try (GenericContainer<?> firstClient = newCurlPeer();
             GenericContainer<?> secondClient = newCurlPeer()) {
            firstClient.start();
            secondClient.start();

            for (int i = 0; i < contactLimit; i++) {
                assertEquals("200", statusViaContainer(firstClient, "198.51.100." + i),
                        "client 1, request " + i + " should succeed within its own contact limit");
            }
            assertEquals("429", statusViaContainer(firstClient, "198.51.100.254"),
                    "client 1 must be rate-limited once its own bucket is exhausted");

            for (int i = 0; i < contactLimit; i++) {
                assertEquals("200", statusViaContainer(secondClient, "203.0.113." + i),
                        "client 2, request " + i + " should succeed within its own, independent contact limit");
            }
            assertEquals("429", statusViaContainer(secondClient, "203.0.113.254"),
                    "client 2 must be independently rate-limited too, once its own bucket is exhausted");

            assertEquals("429", statusViaContainer(firstClient, null),
                    "client 1 must still be blocked, unaffected by client 2's independent traffic");
        }
    }
}
