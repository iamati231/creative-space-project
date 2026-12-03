package de.creativespace.backend;

import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.test.context.ActiveProfiles;
import org.testcontainers.containers.PostgreSQLContainer;

/**
 * Shared base for integration tests: a real Postgres (via Testcontainers) wired in through
 * {@code @ServiceConnection} so Flyway migrations run against it exactly like in prod, instead
 * of guessing at a driver with no datasource configured at all.
 *
 * The container is started once in a static initializer (not via @Testcontainers/@Container)
 * and never stopped explicitly, so every subclass that extends this base shares the same
 * running container and - since the Spring context configuration is then identical across
 * subclasses - the same cached ApplicationContext too. The Ryuk reaper Testcontainers starts
 * alongside it cleans it up when the JVM exits.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
public abstract class AbstractIntegrationTest {

    /** Must match app.admin.password in src/test/resources/application-test.properties. */
    public static final String TEST_ADMIN_PASSWORD = "Test1234!";

    @ServiceConnection
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static {
        POSTGRES.start();
    }
}
