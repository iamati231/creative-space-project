package de.creativespace.backend.auth.dto;

import de.creativespace.backend.auth.AppUser;

import java.time.LocalDateTime;

public record UserDto(
        Long id,
        String username,
        String email,
        String role,
        boolean enabled,
        LocalDateTime createdAt
) {
    public static UserDto from(AppUser user) {
        return new UserDto(
                user.getId(),
                user.getUsername(),
                user.getEmail(),
                user.getRole(),
                user.isEnabled(),
                user.getCreatedAt()
        );
    }
}
