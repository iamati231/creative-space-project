package de.creativespace.backend.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

import java.util.List;

@Component
@ConfigurationProperties(prefix = "app")
public class AppProperties {

    private String uploadDir = "./uploads";
    private Cors cors = new Cors();
    private Mail mail = new Mail();
    private Admin admin = new Admin();
    private Jwt jwt = new Jwt();

    public String getUploadDir() { return uploadDir; }
    public void setUploadDir(String uploadDir) { this.uploadDir = uploadDir; }

    public Cors getCors() { return cors; }
    public void setCors(Cors cors) { this.cors = cors; }

    public Mail getMail() { return mail; }
    public void setMail(Mail mail) { this.mail = mail; }

    public Admin getAdmin() { return admin; }
    public void setAdmin(Admin admin) { this.admin = admin; }

    public Jwt getJwt() { return jwt; }
    public void setJwt(Jwt jwt) { this.jwt = jwt; }

    public static class Cors {
        private List<String> allowedOrigins = List.of("http://localhost:3000");

        public List<String> getAllowedOrigins() { return allowedOrigins; }
        public void setAllowedOrigins(List<String> allowedOrigins) { this.allowedOrigins = allowedOrigins; }
    }

    public static class Mail {
        /** Empfänger-Adresse (Fallback – wird durch DB-Settings überschrieben) */
        private String to = "";
        /** SMTP-Absender-Adresse (technischer Sender) */
        private String sender = "noreply@creativespace.de";

        public String getTo() { return to; }
        public void setTo(String to) { this.to = to; }

        public String getSender() { return sender; }
        public void setSender(String sender) { this.sender = sender; }
    }

    public static class Admin {
        private String username = "admin";
        private String email = "admin@example.com";
        private String password = "changeme123!";

        public String getUsername() { return username; }
        public void setUsername(String username) { this.username = username; }

        public String getEmail() { return email; }
        public void setEmail(String email) { this.email = email; }

        public String getPassword() { return password; }
        public void setPassword(String password) { this.password = password; }
    }

    public static class Jwt {
        private String secret = "Y2hhbmdlbWUtcGxlYXNlLXRoaXMtaXMtbm90LXNlY3VyZS1pbi1wcm9k";
        private long expiration = 86400000L;

        public String getSecret() { return secret; }
        public void setSecret(String secret) { this.secret = secret; }

        public long getExpiration() { return expiration; }
        public void setExpiration(long expiration) { this.expiration = expiration; }
    }
}
