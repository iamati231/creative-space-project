package de.creativespace.backend.contact;

import de.creativespace.backend.config.AppProperties;
import de.creativespace.backend.notification.MailService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.core.io.FileSystemResource;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ContactServiceTest {

    @Test
    void parseAttachments_readsJsonArray_andLocatesTheRealFile(@TempDir Path uploadDir) throws Exception {
        String filename = "abc-123_photo.png";
        Files.createFile(uploadDir.resolve(filename));
        String storedAsJson = "[\"" + filename + "\"]";

        List<String> names = ContactService.parseAttachments(storedAsJson, uploadDir);

        assertEquals(List.of(filename), names);
        assertTrue(Files.exists(uploadDir.resolve(names.get(0))), "parsed name must match a real file, not a JSON-quoted token");
    }

    @Test
    void isAttachmentClean_failsClosed_whenScannerBinaryIsMissing(@TempDir Path uploadDir) throws Exception {
        AppProperties appProperties = new AppProperties();
        appProperties.setUploadDir(uploadDir.toString());
        ContactService contactService = new ContactService(null, appProperties, null, null);

        Path file = uploadDir.resolve("test.txt");
        Files.writeString(file, "hello");

        // shortcut: relies on "clamscan" being absent from PATH, true on every machine this
        // project ships to today (that absence is exactly the bug being fixed) — if a scanner
        // is ever bundled, stub the availability check instead of relying on the environment.
        assertFalse(contactService.isAttachmentClean(new FileSystemResource(file)));
    }

    @Test
    void save_marksNotificationFailed_whenMailSendingFails(@TempDir Path uploadDir) throws Exception {
        AppProperties appProperties = new AppProperties();
        appProperties.setUploadDir(uploadDir.toString());

        ContactRepository contactRepository = mock(ContactRepository.class);
        when(contactRepository.save(any(Contact.class))).thenAnswer(inv -> inv.getArgument(0));

        MailService mailService = mock(MailService.class);
        when(mailService.sendContactNotification(any(Contact.class))).thenReturn(false);

        ContactService contactService = new ContactService(contactRepository, appProperties, mailService, null);

        Contact saved = contactService.save("Max Muster", "max@example.com", "Hallo", "Testnachricht", null);

        assertTrue(saved.isNotificationFailed());
    }
}
