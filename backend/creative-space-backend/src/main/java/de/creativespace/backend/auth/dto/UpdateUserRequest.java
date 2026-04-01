package de.creativespace.backend.auth.dto;

public record UpdateUserRequest(
        String email,
        String role,
        Boolean enabled
) {}
