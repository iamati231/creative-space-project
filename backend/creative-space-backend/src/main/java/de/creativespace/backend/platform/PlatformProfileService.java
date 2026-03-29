package de.creativespace.backend.platform;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.InputStream;

@Service
public class PlatformProfileService {

    private static final String DEFAULT_PROFILE_PATH = "platform/default-profile.json";

    private final ObjectMapper objectMapper;

    public PlatformProfileService(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public JsonNode getDefaultProfile() {
        try (InputStream inputStream = new ClassPathResource(DEFAULT_PROFILE_PATH).getInputStream()) {
            return objectMapper.readTree(inputStream);
        } catch (IOException exception) {
            throw new IllegalStateException("Could not load platform profile configuration.", exception);
        }
    }
}
