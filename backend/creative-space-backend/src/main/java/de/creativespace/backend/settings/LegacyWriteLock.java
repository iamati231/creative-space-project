package de.creativespace.backend.settings;

import de.creativespace.backend.common.ApiResponse;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.Collection;
import java.util.List;
import java.util.function.Supplier;

/**
 * The write lock on the legacy site content (#33). Once the site is served from the pages tables, the
 * Settings under {@code content.} and {@code seo.} and their translations are frozen: nothing that still
 * writes them (the Blog manager, the page builder, a script) may change what is no longer read. That is
 * enforced here, on the server, by the two admin controllers that write them. Off until
 * {@code system.pages.legacyWriteLock} is "true" (flipped through the ordinary settings API); every other key
 * stays writable, and the seeders, which use the services and not the controllers, are not affected.
 *
 * <p>The header and the footer ({@code content.header.}, {@code content.footer.}) are not part of the pages;
 * they stay Settings that the site keeps reading, so they stay writable.
 *
 * <p><b>A write that is already running when the lock is switched on must not slip through.</b> Looking at
 * the flag before writing ({@link #blocks}) is only a cheap early answer: a write that has passed that look
 * but not yet committed (it waits for a row, or for DeepL) could land after the lock was switched on, after
 * the last copy of the content was taken. So a guarded write runs through {@link #write}: in one transaction
 * that reads the flag with {@code SELECT ... FOR SHARE} and keeps that row lock until the write has
 * committed. Switching the flag on is an update of that row, so it waits for every write that got that far,
 * and a write that starts later sees the flag. Nothing guarded can commit after the switch has.
 * <p>
 * Flyway seeds the row ({@code V14}): without a row there would be nothing to lock.
 */
@Component
public class LegacyWriteLock {

    public static final String KEY = "system.pages.legacyWriteLock";

    public static final String MESSAGE = "Die Inhalte der Website werden in den Seiten gepflegt; "
            + "Schreibzugriffe auf 'content.' und 'seo.' sind gesperrt.";

    private static final List<String> GUARDED_PREFIXES = List.of("content.", "seo.");

    /** Kept out of the lock: the layout around the pages is not migrated and is still edited as Settings. */
    private static final List<String> OPEN_PREFIXES = List.of("content.header.", "content.footer.");

    /** The lock is on and the write was refused; thrown inside {@link #write}, answered with 423 by the controllers. */
    public static class Locked extends RuntimeException {
        public Locked() {
            super(MESSAGE);
        }
    }

    private final SettingsService settings;
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;

    public LegacyWriteLock(SettingsService settings, JdbcTemplate jdbc, PlatformTransactionManager transactionManager) {
        this.settings = settings;
        this.jdbc = jdbc;
        this.transaction = new TransactionTemplate(transactionManager);
    }

    /** Whether a write to this settings or translation key must be refused right now (the early answer; see {@link #write}). */
    public boolean blocks(String key) {
        return guarded(key) && isOn();
    }

    /** Whether any of the keys must be refused: a bulk write is all or nothing. */
    public boolean blocksAny(Collection<String> keys) {
        return keys.stream().anyMatch(LegacyWriteLock::guarded) && isOn();
    }

    /**
     * Runs a write to this key. A guarded key is written inside a transaction that holds the lock row
     * {@code FOR SHARE} until the commit, and is refused ({@link Locked}) when the lock is on by then; any
     * other key is written as it is.
     */
    public <T> T write(String key, Supplier<T> write) {
        return guarded(key) ? writeLocked(write) : write.get();
    }

    /** As {@link #write(String, Supplier)} for a bulk write: guarded when any of the keys is. */
    public <T> T writeAll(Collection<String> keys, Supplier<T> write) {
        return keys.stream().anyMatch(LegacyWriteLock::guarded) ? writeLocked(write) : write.get();
    }

    private <T> T writeLocked(Supplier<T> write) {
        return transaction.execute(status -> {
            // A native read: the persistence context of the request would answer from its cache, and FOR SHARE is
            // what makes the activation (an update of this row) wait for the write below, and for nothing else.
            List<String> flag = jdbc.queryForList("SELECT setting_value FROM settings WHERE setting_key = ? FOR SHARE",
                    String.class, KEY);
            if (!flag.isEmpty() && isTrue(flag.get(0))) {
                throw new Locked();
            }
            return write.get();
        });
    }

    /** The 423 answer for a refused write. */
    public <T> ResponseEntity<ApiResponse<T>> refusal() {
        return ResponseEntity.status(HttpStatus.LOCKED).body(ApiResponse.error(MESSAGE));
    }

    public boolean isOn() {
        return isTrue(settings.getOrNull(KEY));
    }

    /** How the marker settings (this lock, the cutover) are read: "true", whatever its case or the spaces around it. */
    public static boolean isTrue(String flag) {
        return flag != null && "true".equalsIgnoreCase(flag.trim());
    }

    private static boolean guarded(String key) {
        return key != null
                && GUARDED_PREFIXES.stream().anyMatch(key::startsWith)
                && OPEN_PREFIXES.stream().noneMatch(key::startsWith);
    }
}
