package de.creativespace.backend.platform;

import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/platform")
@CrossOrigin(origins = "http://localhost:3000")
public class PlatformController {

    private final PlatformProfileService platformProfileService;

    public PlatformController(PlatformProfileService platformProfileService) {
        this.platformProfileService = platformProfileService;
    }

    @GetMapping("/profile")
    public JsonNode getProfile() {
        return platformProfileService.getDefaultProfile();
    }
}
