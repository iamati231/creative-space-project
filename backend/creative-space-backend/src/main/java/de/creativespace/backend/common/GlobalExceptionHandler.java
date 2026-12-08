package de.creativespace.backend.common;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

/**
 * Extends Spring's own handler base so its routing/dispatch exceptions (NoResourceFoundException,
 * HttpRequestMethodNotSupportedException, HttpMediaTypeNotSupportedException, ...) keep their real
 * 4xx status (see #65) instead of being flattened to a 500. This single override only changes the
 * response body shape to ApiResponse; genuinely unhandled exceptions still log server-side and
 * return a generic message instead of leaking exception internals to callers.
 */
@RestControllerAdvice
public class GlobalExceptionHandler extends ResponseEntityExceptionHandler {

    private static final Logger logger = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    // ResponseEntityExceptionHandler's own @ExceptionHandler methods only cover a fixed list of
    // Spring MVC routing/binding exceptions, all of which end up in handleExceptionInternal below -
    // they never match a genuinely unexpected exception (e.g. a RuntimeException from application
    // code), which would otherwise fall through this advice entirely instead of coming back in the
    // project's ApiResponse shape. Spring always dispatches to the most specific matching handler,
    // so this is only ever reached once none of those more specific ones apply.
    @ExceptionHandler(Exception.class)
    public ResponseEntity<Object> handleUnexpectedException(Exception ex, WebRequest request) {
        return handleExceptionInternal(ex, null, HttpHeaders.EMPTY, HttpStatus.INTERNAL_SERVER_ERROR, request);
    }

    @Override
    protected ResponseEntity<Object> handleExceptionInternal(Exception ex, Object body, HttpHeaders headers,
            HttpStatusCode statusCode, WebRequest request) {
        if (statusCode.is5xxServerError()) {
            logger.error("Unhandled exception", ex);
            return ResponseEntity.status(statusCode).headers(headers)
                    .body(ApiResponse.error("Ein interner Fehler ist aufgetreten."));
        }
        String detail = ex instanceof ErrorResponse errorResponse ? errorResponse.getBody().getDetail() : null;
        return ResponseEntity.status(statusCode).headers(headers)
                .body(ApiResponse.error(detail != null ? detail : ex.getMessage()));
    }
}
