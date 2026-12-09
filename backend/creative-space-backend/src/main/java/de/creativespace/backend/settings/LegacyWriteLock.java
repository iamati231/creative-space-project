package de.creativespace.backend.settings;

import de.creativespace.backend.common.ApiResponse;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.List;

/**
 * The write lock on the legacy site content (#33). Once the site is served from the pages tables, the
 * Settings under {@code content.} and {@code seo.} and their translations are frozen: nothing that still
 * writes them (the Blog manager, the page builder, a script) may change what is no longer read. That is
 * enforced here, on the server, by the two admin controllers that write them. Off until
 * {@code system.pages.legacyWriteLock} is "true" (flipped through the ordinary settings API, together with
 * {@code system.pages.cutover}); every other key stays writable, and the seeders, which use the services
 * and not the controllers, are not affected.
 */
@Component
public class LegacyWriteLock {

    public static final String KEY = "system.pages.legacyWriteLock";

    public static final String MESSAGE = "Die Inhalte der Website werden in den Seiten gepflegt; "
            + "Schreibzugriffe auf 'content.' und 'seo.' sind gesperrt.";

    private static final List<String> GUARDED_PREFIXES = List.of("content.", "seo.");

    private final SettingsService settings;

    public LegacyWriteLock(SettingsService settings) {
        this.settings = settings;
    }

    /** Whether a write to this settings or translation key must be refused right now. */
    public boolean blocks(String key) {
        return guarded(key) && isOn();
    }

    /** Whether any of the keys must be refused: a bulk write is all or nothing. */
    public boolean blocksAny(Collection<String> keys) {
        return keys.stream().anyMatch(LegacyWriteLock::guarded) && isOn();
    }

    /** The 423 answer for a refused write. */
    public <T> ResponseEntity<ApiResponse<T>> refusal() {
        return ResponseEntity.status(HttpStatus.LOCKED).body(ApiResponse.error(MESSAGE));
    }

    private boolean isOn() {
        String flag = settings.getOrNull(KEY);
        return flag != null && "true".equalsIgnoreCase(flag.trim());
    }

    private static boolean guarded(String key) {
        return key != null && GUARDED_PREFIXES.stream().anyMatch(key::startsWith);
    }
}
