package de.creativespace.backend.csp;

import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/csp-report")
public class CspReportController {

    private static final Logger log = LoggerFactory.getLogger(CspReportController.class);
    private static final int MAX_LOG = 400;

    @PostMapping(consumes = {"application/csp-report", "application/reports+json", "application/json"})
    public ResponseEntity<Void> report(@RequestBody(required = false) String body,
                                       HttpServletRequest req) {
        log.warn("CSP violation [{}]: {}", req.getRemoteAddr(), sanitize(body));
        return ResponseEntity.noContent().build();
    }

    // Prevents log-forging (strips control chars) and limits length.
    private static String sanitize(String s) {
        if (s == null) return "(empty)";
        String clean = s.replaceAll("[\\r\\n\\t]", " ").replaceAll("[^\\x20-\\x7E]", "?");
        return clean.length() > MAX_LOG ? clean.substring(0, MAX_LOG) + "…" : clean;
    }
}
