package de.creativespace.backend.auth;

import de.creativespace.backend.audit.AuditLogService;
import de.creativespace.backend.auth.dto.ChangePasswordRequest;
import de.creativespace.backend.auth.dto.CreateUserRequest;
import de.creativespace.backend.auth.dto.UpdateUserRequest;
import de.creativespace.backend.auth.dto.UserDto;
import de.creativespace.backend.common.ApiResponse;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.List;

@RestController
@RequestMapping("/api/admin/users")
public class UserController {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuditLogService auditLogService;

    public UserController(UserRepository userRepository,
                          PasswordEncoder passwordEncoder,
                          AuditLogService auditLogService) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.auditLogService = auditLogService;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<List<UserDto>>> listUsers() {
        List<UserDto> users = userRepository.findAll().stream()
                .map(UserDto::from)
                .toList();
        return ResponseEntity.ok(ApiResponse.ok("Benutzer geladen", users));
    }

    @PostMapping
    public ResponseEntity<ApiResponse<UserDto>> createUser(@Valid @RequestBody CreateUserRequest req,
                                                            Authentication auth) {
        if (userRepository.existsByUsername(req.username())) {
            return ResponseEntity.badRequest().body(ApiResponse.error("Benutzername bereits vergeben"));
        }
        if (userRepository.existsByEmail(req.email())) {
            return ResponseEntity.badRequest().body(ApiResponse.error("E-Mail bereits vergeben"));
        }

        AppUser user = new AppUser();
        user.setUsername(req.username());
        user.setEmail(req.email());
        user.setPassword(passwordEncoder.encode(req.password()));
        user.setRole(req.role() != null ? req.role() : "USER");
        AppUser saved = userRepository.save(user);

        auditLogService.log("CREATE", "USER", saved.getId().toString(),
                "Benutzer '" + saved.getUsername() + "' erstellt von " + auth.getName());

        return ResponseEntity.ok(ApiResponse.ok("Benutzer erstellt", UserDto.from(saved)));
    }

    @PutMapping("/{id}")
    public ResponseEntity<ApiResponse<UserDto>> updateUser(@PathVariable Long id,
                                                            @Valid @RequestBody UpdateUserRequest req,
                                                            Authentication auth) {
        return userRepository.findById(id)
                .map(user -> {
                    if (req.email() != null && !req.email().equals(user.getEmail())) {
                        if (userRepository.existsByEmail(req.email())) {
                            return ResponseEntity.badRequest()
                                    .<ApiResponse<UserDto>>body(ApiResponse.error("E-Mail bereits vergeben"));
                        }
                        user.setEmail(req.email());
                    }
                    if (req.role() != null) user.setRole(req.role());
                    if (req.enabled() != null) user.setEnabled(req.enabled());
                    AppUser saved = userRepository.save(user);
                    auditLogService.log("UPDATE", "USER", id.toString(),
                            "Benutzer '" + saved.getUsername() + "' aktualisiert von " + auth.getName());
                    return ResponseEntity.ok(ApiResponse.ok("Benutzer aktualisiert", UserDto.from(saved)));
                })
                .orElse(ResponseEntity.notFound().build());
    }

    @PutMapping("/{id}/password")
    public ResponseEntity<ApiResponse<Void>> changePassword(@PathVariable Long id,
                                                             @Valid @RequestBody ChangePasswordRequest req,
                                                             Authentication auth) {
        return userRepository.findById(id)
                .map(user -> {
                    user.setPassword(passwordEncoder.encode(req.newPassword()));
                    user.setTokenValidAfter(LocalDateTime.now());
                    userRepository.save(user);
                    auditLogService.log("PASSWORD_CHANGE", "USER", id.toString(),
                            "Passwort für '" + user.getUsername() + "' geändert von " + auth.getName());
                    return ResponseEntity.ok(ApiResponse.<Void>ok("Passwort geändert"));
                })
                .orElse(ResponseEntity.notFound().build());
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<ApiResponse<Void>> deleteUser(@PathVariable Long id,
                                                         Authentication auth) {
        return userRepository.findById(id)
                .map(user -> {
                    if (user.getUsername().equals(auth.getName())) {
                        return ResponseEntity.badRequest()
                                .<ApiResponse<Void>>body(ApiResponse.error("Eigener Account kann nicht gelöscht werden"));
                    }
                    userRepository.delete(user);
                    auditLogService.log("DELETE", "USER", id.toString(),
                            "Benutzer '" + user.getUsername() + "' gelöscht von " + auth.getName());
                    return ResponseEntity.ok(ApiResponse.<Void>ok("Benutzer gelöscht"));
                })
                .orElse(ResponseEntity.notFound().build());
    }
}
