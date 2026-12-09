package de.creativespace.backend.pages;

import de.creativespace.backend.common.ApiResponse;
import de.creativespace.backend.pages.PageService.PageConflictException;
import de.creativespace.backend.pages.PageService.PageNotFoundException;
import de.creativespace.backend.pages.PageService.PageValidationException;
import de.creativespace.backend.pages.PageService.PageView;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/**
 * Maps the page domain exceptions (and unreadable request bodies) to 404/400/409. Scoped to this
 * package and ordered first because GlobalExceptionHandler's catch-all {@code Exception.class} would
 * otherwise turn them into a 500 whenever it is consulted before this advice.
 */
@RestControllerAdvice(basePackageClasses = PageExceptionHandler.class)
@Order(Ordered.HIGHEST_PRECEDENCE)
class PageExceptionHandler {

    private final PageService pageService;

    PageExceptionHandler(PageService pageService) {
        this.pageService = pageService;
    }

    @ExceptionHandler(PageNotFoundException.class)
    ResponseEntity<ApiResponse<Void>> notFound(PageNotFoundException e) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(ApiResponse.error(e.getMessage()));
    }

    @ExceptionHandler(PageValidationException.class)
    ResponseEntity<ApiResponse<Void>> invalid(PageValidationException e) {
        return ResponseEntity.badRequest().body(ApiResponse.error(e.getMessage()));
    }

    /**
     * A missing or malformed body on the endpoints that read a typed one (publish, unpublish, discard,
     * restore). Spring's own message for this names the controller method and parser internals.
     */
    @ExceptionHandler(HttpMessageNotReadableException.class)
    ResponseEntity<ApiResponse<Void>> unreadable() {
        return ResponseEntity.badRequest()
                .body(ApiResponse.error("Der Request-Body fehlt oder ist kein gültiges JSON-Dokument."));
    }

    @ExceptionHandler(LegacyPagesMigration.MigrationRefusedException.class)
    ResponseEntity<ApiResponse<Void>> migrationRefused(LegacyPagesMigration.MigrationRefusedException e) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(ApiResponse.error(e.getMessage()));
    }

    @ExceptionHandler(LegacyPagesMigration.MigrationFailedException.class)
    ResponseEntity<ApiResponse<Void>> migrationFailed(LegacyPagesMigration.MigrationFailedException e) {
        return ResponseEntity.unprocessableEntity().body(ApiResponse.error(e.getMessage()));
    }

    @ExceptionHandler(PagesTransfer.ImportRefusedException.class)
    ResponseEntity<ApiResponse<Void>> importRefused(PagesTransfer.ImportRefusedException e) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(ApiResponse.error(e.getMessage()));
    }

    @ExceptionHandler(PagesTransfer.ImportRejectedException.class)
    ResponseEntity<ApiResponse<Void>> importRejected(PagesTransfer.ImportRejectedException e) {
        return ResponseEntity.unprocessableEntity().body(ApiResponse.error(e.getMessage()));
    }

    /** {@code data} carries the page's current state so the client can reconcile without a second request. */
    @ExceptionHandler(PageConflictException.class)
    ResponseEntity<ApiResponse<PageView>> conflict(PageConflictException e) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(new ApiResponse<>(false, e.getMessage(), currentState(e)));
    }

    // A conflict the database only caught at flush time (lost optimistic-lock race, unique index) has
    // no state: its transaction is aborted and cannot be read from. By the time this advice runs that
    // transaction is rolled back, so the committed state can be read in a fresh one.
    private PageView currentState(PageConflictException e) {
        if (e.current() != null) {
            return e.current();
        }
        try {
            return pageService.get(e.pageId());
        } catch (PageNotFoundException gone) {
            return null;
        }
    }
}
