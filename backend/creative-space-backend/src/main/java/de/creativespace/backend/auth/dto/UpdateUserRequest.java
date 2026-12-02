package de.creativespace.backend.auth.dto;

import jakarta.validation.constraints.Pattern;

public record UpdateUserRequest(
        String email,
        @Pattern(regexp = "ADMIN|USER", message = "role must be ADMIN or USER") String role,
        Boolean enabled
) {}
