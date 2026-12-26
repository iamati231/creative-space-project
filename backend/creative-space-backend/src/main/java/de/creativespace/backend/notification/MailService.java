package de.creativespace.backend.notification;

import de.creativespace.backend.config.AppProperties;
import de.creativespace.backend.contact.Contact;
import de.creativespace.backend.contact.ContactService;
import de.creativespace.backend.settings.SettingsService;
import jakarta.mail.MessagingException;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mail.MailException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.thymeleaf.TemplateEngine;
import org.thymeleaf.context.Context;

import java.io.File;
import java.io.UnsupportedEncodingException;
import java.nio.file.Paths;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;

@Service
public class MailService {

    private static final Logger log = LoggerFactory.getLogger(MailService.class);

    @Autowired(required = false)
    private JavaMailSender mailSender;

    private final AppProperties appProperties;
    private final SettingsService settingsService;
    private final TemplateEngine templateEngine;

    public MailService(AppProperties appProperties,
                       SettingsService settingsService,
                       TemplateEngine templateEngine) {
        this.appProperties = appProperties;
        this.settingsService = settingsService;
        this.templateEngine = templateEngine;
    }

    public boolean sendContactNotification(Contact contact) {
        if (mailSender == null) {
            log.warn("JavaMailSender nicht konfiguriert – E-Mail-Versand übersprungen.");
            return false;
        }

        String mailTo     = settingsService.get("mail.to",             appProperties.getMail().getTo());
        String mailFrom   = settingsService.get("mail.sender",         appProperties.getMail().getSender());
        String subjectPfx = settingsService.get("mail.subject.prefix", "Neue Kontaktanfrage");
        String siteName   = settingsService.get("site.name",           "CreativeSpace");

        if (mailTo == null || mailTo.isBlank()) {
            log.warn("Kein mail.to konfiguriert – E-Mail-Versand übersprungen.");
            return false;
        }

        List<String> attachments = ContactService.parseAttachments(contact.getAttachments(), Paths.get(appProperties.getUploadDir()));

        try {
            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, true, "UTF-8");

            helper.setFrom(new InternetAddress(mailFrom, siteName, "UTF-8"));
            helper.setReplyTo(contact.getEmail());
            helper.setTo(mailTo);
            helper.setSubject(subjectPfx + ": " +
                    (contact.getSubject() != null && !contact.getSubject().isBlank()
                            ? contact.getSubject() : "(kein Betreff)"));

            helper.setText(renderTemplate(contact, siteName, attachments), true);

            // Anhänge
            for (String storedName : attachments) {
                File file = Paths.get(appProperties.getUploadDir()).resolve(storedName).toFile();
                if (file.exists()) {
                    String displayName = storedName.replaceFirst("^[a-f0-9\\-]{36}_", "");
                    helper.addAttachment(displayName, file);
                }
            }

            mailSender.send(message);
            log.info("Kontaktanfrage-E-Mail gesendet an {} (Reply-To: {})", mailTo, contact.getEmail());
            return true;

        } catch (MessagingException | MailException | UnsupportedEncodingException e) {
            log.error("E-Mail-Versand fehlgeschlagen: {}", e.getMessage());
            return false;
        }
    }

    private String renderTemplate(Contact contact, String siteName, List<String> attachments) {
        // createdAt is wall time of the server's zone (UTC in Docker).
        String timestamp = contact.getCreatedAt() != null
                ? contact.getCreatedAt().atZone(ZoneId.systemDefault())
                        .withZoneSameInstant(appProperties.getMail().getTimeZone())
                        .format(DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm"))
                : "–";

        String attachmentInfo = !attachments.isEmpty()
                ? attachments.size() + " Datei(en) im Anhang"
                : "Keine";

        Context ctx = new Context(Locale.GERMAN);
        ctx.setVariable("contact",       contact);
        ctx.setVariable("siteName",      siteName);
        ctx.setVariable("timestamp",     timestamp);
        ctx.setVariable("attachmentInfo", attachmentInfo);

        return templateEngine.process("mail/contact-notification", ctx);
    }
}
