package de.creativespace.backend.notification;

import de.creativespace.backend.config.AppProperties;
import de.creativespace.backend.contact.Contact;
import de.creativespace.backend.settings.SettingsService;
import jakarta.mail.Multipart;
import jakarta.mail.Part;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.util.ReflectionTestUtils;
import org.thymeleaf.spring6.SpringTemplateEngine;
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class MailServiceTest {

    @Test
    void contactNotification_showsTheSubmissionTimeInTheConfiguredZone() throws Exception {
        // A zone no server of this project runs in, so the server's own wall time can't pass by accident.
        AppProperties properties = new Binder(new MapConfigurationPropertySource(
                Map.of("app.mail.to", "owner@example.com", "app.mail.time-zone", "Asia/Kolkata")))
                .bindOrCreate("app", AppProperties.class);

        SettingsService settings = mock(SettingsService.class);
        when(settings.get(anyString(), anyString())).thenAnswer(call -> call.getArgument(1));

        MimeMessage message = new MimeMessage((Session) null);
        JavaMailSender mailSender = mock(JavaMailSender.class);
        when(mailSender.createMimeMessage()).thenReturn(message);

        MailService mailService = new MailService(properties, settings, templateEngine());
        ReflectionTestUtils.setField(mailService, "mailSender", mailSender);

        Contact contact = new Contact();
        contact.setName("Max Muster");
        contact.setEmail("max@example.com");
        contact.setMessage("Hallo");
        // Stored the way the entity writes it: wall time of the server's zone.
        contact.setCreatedAt(LocalDateTime.ofInstant(Instant.parse("2026-12-25T14:14:00Z"), ZoneId.systemDefault()));

        assertTrue(mailService.sendContactNotification(contact));

        String html = htmlOf(message);
        assertTrue(html.contains("25.12.2026 19:44"), () -> "mail body: " + html);
    }

    private static SpringTemplateEngine templateEngine() {
        ClassLoaderTemplateResolver resolver = new ClassLoaderTemplateResolver();
        resolver.setPrefix("templates/");
        resolver.setSuffix(".html");
        resolver.setCharacterEncoding("UTF-8");
        SpringTemplateEngine engine = new SpringTemplateEngine();
        engine.setTemplateResolver(resolver);
        return engine;
    }

    private static String htmlOf(Part part) throws Exception {
        Object content = part.getContent();
        return content instanceof Multipart multipart ? htmlOf(multipart.getBodyPart(0)) : (String) content;
    }
}
