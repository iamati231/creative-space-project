package de.creativespace.backend.audit;

import de.creativespace.backend.common.ApiResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
public class AuditLogController {

    private final AuditLogService auditLogService;

    public AuditLogController(AuditLogService auditLogService) {
        this.auditLogService = auditLogService;
    }

    @GetMapping("/api/admin/audit-logs")
    public ResponseEntity<ApiResponse<List<AuditLog>>> latest() {
        return ResponseEntity.ok(ApiResponse.ok("OK", auditLogService.latest()));
    }
}
