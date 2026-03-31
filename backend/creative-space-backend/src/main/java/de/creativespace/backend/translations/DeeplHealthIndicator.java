package de.creativespace.backend.translations;

import org.springframework.boot.health.contributor.Health;
import org.springframework.boot.health.contributor.HealthIndicator;
import org.springframework.stereotype.Component;

@Component("deepl")
public class DeeplHealthIndicator implements HealthIndicator {

    private final TranslationService translationService;

    public DeeplHealthIndicator(TranslationService translationService) {
        this.translationService = translationService;
    }

    @Override
    public Health health() {
        if (translationService.isDeeplEnabled()) {
            return Health.up()
                    .withDetail("enabled", true)
                    .withDetail("mode", "api-key-configured")
                    .build();
        }

        return Health.unknown()
                .withDetail("enabled", false)
                .withDetail("mode", "missing-or-invalid-api-key")
                .build();
    }
}
