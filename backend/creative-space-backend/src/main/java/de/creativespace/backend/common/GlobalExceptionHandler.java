package de.creativespace.backend.common;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/**
 * Catch-all for exceptions no controller handles itself: logs the real exception server-side
 * and returns a generic ApiResponse error instead of leaking exception internals to callers.
 */
@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger logger = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiResponse<Void>> handleException(Exception e) {
        logger.error("Unhandled exception", e);
        return ResponseEntity.internalServerError().body(ApiResponse.error("Ein interner Fehler ist aufgetreten."));
    }
}
