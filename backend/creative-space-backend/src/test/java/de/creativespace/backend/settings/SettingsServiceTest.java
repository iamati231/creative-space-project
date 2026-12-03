package de.creativespace.backend.settings;

import de.creativespace.backend.translations.TranslationService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.OptimisticLockingFailureException;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SettingsServiceTest {

    @Mock
    private AppSettingRepository repository;

    @Mock
    private TranslationService translationService;

    @Test
    void set_withExpectedVersion_matchingCurrentVersion_savesTheNewValue() {
        SettingsService service = new SettingsService(repository, translationService);
        AppSetting existing = new AppSetting();
        existing.setKey("page.builder.layout");
        existing.setValue("old-blob");
        existing.setVersion(3L);
        when(repository.findById("page.builder.layout")).thenReturn(Optional.of(existing));
        when(repository.save(any(AppSetting.class))).thenAnswer(inv -> inv.getArgument(0));

        AppSetting result = service.set("page.builder.layout", "new-blob", 3L);

        assertEquals("new-blob", result.getValue());
        verify(repository).save(existing);
    }

    @Test
    void set_withStaleExpectedVersion_throwsConflict_andNeverSaves() {
        SettingsService service = new SettingsService(repository, translationService);
        AppSetting existing = new AppSetting();
        existing.setKey("page.builder.layout");
        existing.setValue("old-blob");
        existing.setVersion(5L); // another admin's concurrent update already moved this on
        when(repository.findById("page.builder.layout")).thenReturn(Optional.of(existing));

        assertThrows(OptimisticLockingFailureException.class,
                () -> service.set("page.builder.layout", "new-blob", 3L));

        verify(repository, never()).save(any());
    }

    @Test
    void set_withExpectedVersion_onARowThatDoesNotExistYet_throwsConflict_andNeverSaves() {
        SettingsService service = new SettingsService(repository, translationService);
        when(repository.findById("brand-new.key")).thenReturn(Optional.empty());

        // A fresh row has no version yet (null); a caller passing a real expectedVersion was
        // wrong about the row already existing, so this must conflict rather than silently create it.
        assertThrows(OptimisticLockingFailureException.class,
                () -> service.set("brand-new.key", "value", 7L));

        verify(repository, never()).save(any());
    }
}
