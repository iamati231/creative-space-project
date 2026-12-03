package de.creativespace.backend.audit;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class AuditLogService {

    private final AuditLogRepository repository;

    public AuditLogService(AuditLogRepository repository) {
        this.repository = repository;
    }

    /**
     * Einfaches Log ohne Wertänderung.
     * performedBy wird automatisch aus dem Security-Context ermittelt.
     */
    public void log(String action, String entityType, String entityId, String details) {
        log(action, entityType, entityId, details, null, null);
    }

    /**
     * Log mit altem und neuem Wert (z. B. bei Setting-Änderungen).
     * performedBy wird automatisch aus dem Security-Context ermittelt.
     */
    public void log(String action, String entityType, String entityId,
                    String details, String oldValue, String newValue) {
        AuditLog entry = new AuditLog();
        entry.setAction(action);
        entry.setEntityType(entityType);
        entry.setEntityId(entityId);
        entry.setDetails(details);
        entry.setPerformedBy(resolveCurrentUser());
        entry.setOldValue(oldValue);
        entry.setNewValue(newValue);
        repository.save(entry);
    }

    /** Letzten 200 Einträge, neueste zuerst. */
    public List<AuditLog> latest() {
        return repository.findTop200ByOrderByCreatedAtDesc();
    }

    // ── Hilfsmethoden ──────────────────────────────────────────────────────────

    private String resolveCurrentUser() {
        try {
            Authentication auth = SecurityContextHolder.getContext().getAuthentication();
            if (auth != null && auth.isAuthenticated()
                    && !"anonymousUser".equals(String.valueOf(auth.getPrincipal()))) {
                return auth.getName();
            }
        } catch (Exception ignored) {
            // Kein Security-Context (z. B. in Seedern/Tests)
        }
        return "system";
    }
}
