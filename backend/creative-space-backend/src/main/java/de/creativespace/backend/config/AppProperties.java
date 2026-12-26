package de.creativespace.backend.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

import java.time.ZoneId;
import java.util.List;

@Component
@ConfigurationProperties(prefix = "app")
public class AppProperties {

    private String uploadDir = "./uploads";
    private Cors cors = new Cors();
    private Mail mail = new Mail();
    private Admin admin = new Admin();
    private Jwt jwt = new Jwt();
    private RateLimit rateLimit = new RateLimit();
    /** Where {@link de.creativespace.backend.pages.FrontendShell} fetches the built index.html to stamp
     *  per-page SEO tags into (#43) - this project's own nginx/frontend service name in docker-compose.yml,
     *  same scoping rationale as {@link RateLimit#trustedProxies}. */
    private String frontendShellUrl = "http://frontend";

    public String getUploadDir() { return uploadDir; }
    public void setUploadDir(String uploadDir) { this.uploadDir = uploadDir; }

    public String getFrontendShellUrl() { return frontendShellUrl; }
    public void setFrontendShellUrl(String frontendShellUrl) { this.frontendShellUrl = frontendShellUrl; }

    public Cors getCors() { return cors; }
    public void setCors(Cors cors) { this.cors = cors; }

    public Mail getMail() { return mail; }
    public void setMail(Mail mail) { this.mail = mail; }

    public Admin getAdmin() { return admin; }
    public void setAdmin(Admin admin) { this.admin = admin; }

    public Jwt getJwt() { return jwt; }
    public void setJwt(Jwt jwt) { this.jwt = jwt; }

    public RateLimit getRateLimit() { return rateLimit; }
    public void setRateLimit(RateLimit rateLimit) { this.rateLimit = rateLimit; }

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
        /** Zone of the times written into mails: a mail has no browser that could convert them. */
        private ZoneId timeZone = ZoneId.of("Europe/Berlin");

        public ZoneId getTimeZone() { return timeZone; }
        public void setTimeZone(ZoneId timeZone) { this.timeZone = timeZone; }

        public String getTo() { return to; }
        public void setTo(String to) { this.to = to; }

        public String getSender() { return sender; }
        public void setSender(String sender) { this.sender = sender; }
    }

    public static class Admin {
        private String username = "admin";
        private String email = "admin@example.com";
        private String password;

        public String getUsername() { return username; }
        public void setUsername(String username) { this.username = username; }

        public String getEmail() { return email; }
        public void setEmail(String email) { this.email = email; }

        public String getPassword() { return password; }
        public void setPassword(String password) { this.password = password; }
    }

    public static class Jwt {
        private String secret;
        private long expiration = 86400000L;

        public String getSecret() { return secret; }
        public void setSecret(String secret) { this.secret = secret; }

        public long getExpiration() { return expiration; }
        public void setExpiration(long expiration) { this.expiration = expiration; }
    }

    /** Defaults match production's long-standing anti-abuse limits for anonymous traffic.
     *  Only an environment with a fundamentally different client profile — a single trusted
     *  CI/E2E runner issuing far more requests per minute than any real visitor would — should
     *  override these (see docker-compose.ci.yml).
     *  publicPerMinute=60: a single page load can cost 10-15 requests (page content/branding/
     *  translation calls plus a handful of admin-uploaded portfolio/logo/favicon images served
     *  via /api/public/assets/**), so 30 left too little room for a couple of reloads; 60 covers
     *  several loads per minute of a richly-populated site without being effectively unlimited. */
    public static class RateLimit {
        private int publicPerMinute = 60;
        private int contactPerMinute = 3;
        private int loginPerMinute = 5;
        /** Reverse proxies allowed to supply the real client IP via X-Forwarded-For (see
         *  RateLimitFilter). Each entry is either a literal IP/CIDR or a hostname, resolved to its
         *  current address(es) and re-resolved periodically. Default is "frontend", this project's
         *  own nginx service name in docker-compose.yml - scoped to that one proxy, not the whole
         *  Docker bridge pool it happens to sit in. A deployment with a different proxy topology
         *  (cloud LB, k8s ingress, ...) must override this to that proxy's real hostname/address. */
        private List<String> trustedProxies = List.of("frontend");

        public int getPublicPerMinute() { return publicPerMinute; }
        public void setPublicPerMinute(int publicPerMinute) { this.publicPerMinute = publicPerMinute; }

        public int getContactPerMinute() { return contactPerMinute; }
        public void setContactPerMinute(int contactPerMinute) { this.contactPerMinute = contactPerMinute; }

        public int getLoginPerMinute() { return loginPerMinute; }
        public void setLoginPerMinute(int loginPerMinute) { this.loginPerMinute = loginPerMinute; }

        public List<String> getTrustedProxies() { return trustedProxies; }
        public void setTrustedProxies(List<String> trustedProxies) { this.trustedProxies = trustedProxies; }
    }
}
