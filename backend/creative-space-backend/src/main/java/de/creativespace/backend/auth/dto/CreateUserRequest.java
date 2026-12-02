package de.creativespace.backend.auth.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record CreateUserRequest(
        String username,
        String email,
        @NotBlank @Size(min = 12) String password,
        @Pattern(regexp = "ADMIN|USER", message = "role must be ADMIN or USER") String role
) {}
