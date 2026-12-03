package de.creativespace.backend.translations;

import org.junit.jupiter.api.Test;
import org.springframework.transaction.annotation.Transactional;

import java.lang.reflect.Method;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class TranslationServiceTest {

    // shortcut: checks annotation placement via reflection rather than proving no DB connection
    // is held during the DeepL call; upgrade to a @SpringBootTest with a slow fake Translator
    // and Hikari pool metrics if this regresses silently again.
    @Test
    void autoTranslateAndSave_isNotTransactional_soTheBlockingDeeplCallHoldsNoDbConnection() throws NoSuchMethodException {
        Method method = TranslationService.class.getMethod(
                "autoTranslateAndSave", String.class, String.class, String.class, String.class);

        assertFalse(method.isAnnotationPresent(Transactional.class),
                "autoTranslateAndSave calls the blocking DeepL HTTP API; making it @Transactional again " +
                        "would hold a pooled DB connection open for the whole network call");
    }

    @Test
    void saveAutoTranslation_wrapsOnlyTheFinalPersistStepInATransaction() throws NoSuchMethodException {
        Method method = TranslationService.class.getMethod(
                "saveAutoTranslation", String.class, String.class, String.class, String.class);

        assertTrue(method.isAnnotationPresent(Transactional.class));
    }
}
