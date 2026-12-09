package de.creativespace.backend.pages;

import de.creativespace.backend.common.ApiResponse;
import de.creativespace.backend.pages.LegacyPagesMigration.RunResult;
import de.creativespace.backend.pages.LegacyPagesMigration.VerifyResult;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Operator endpoints of the Settings-to-Pages migration (#33). ROLE_ADMIN is enforced globally for
 * {@code /api/admin/**} in SecurityConfig. The migration also runs by itself at startup; these exist for the
 * final sync before the cutover (run, then verify must show no deviations) and to look at the report.
 */
@RestController
@RequestMapping("/api/admin/pages/migration")
public class LegacyMigrationController {

    private final LegacyPagesMigration migration;

    public LegacyMigrationController(LegacyPagesMigration migration) {
        this.migration = migration;
    }

    /** {@code force} rebuilds the mirror even when it already matches (for example after a page of it was edited). */
    @PostMapping("/run")
    public ResponseEntity<ApiResponse<RunResult>> run(@RequestParam(defaultValue = "false") boolean force) {
        return ResponseEntity.ok(ApiResponse.ok("Migration ausgeführt", migration.run(force)));
    }

    @GetMapping("/verify")
    public ResponseEntity<ApiResponse<VerifyResult>> verify() {
        return ResponseEntity.ok(ApiResponse.ok("OK", migration.verify()));
    }
}
