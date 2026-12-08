package de.creativespace.backend.config;

import org.springframework.context.MessageSource;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.support.ReloadableResourceBundleMessageSource;
import org.springframework.web.servlet.LocaleResolver;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.i18n.AcceptHeaderLocaleResolver;

import java.util.List;
import java.util.Locale;

@Configuration
public class I18nConfig implements WebMvcConfigurer {

    public static final List<Locale> SUPPORTED_LOCALES = List.of(Locale.GERMAN, Locale.ENGLISH, new Locale("tr"));

    @Bean
    public LocaleResolver localeResolver() {
        return buildLocaleResolver();
    }

    @Bean
    public MessageSource messageSource() {
        return buildMessageSource();
    }

    // Exposed as static factories (not just private @Bean bodies) so RateLimitFilter's test-only
    // constructor can build the same real, classpath-backed resolver/source instead of duplicating
    // this configuration or depending on a Spring context in a plain unit test.
    public static LocaleResolver buildLocaleResolver() {
        AcceptHeaderLocaleResolver resolver = new AcceptHeaderLocaleResolver();
        resolver.setDefaultLocale(Locale.GERMAN);
        resolver.setSupportedLocales(SUPPORTED_LOCALES);
        return resolver;
    }

    public static MessageSource buildMessageSource() {
        ReloadableResourceBundleMessageSource messageSource = new ReloadableResourceBundleMessageSource();
        messageSource.setBasename("classpath:messages");
        messageSource.setDefaultEncoding("UTF-8");
        messageSource.setCacheSeconds(3600);
        return messageSource;
    }

}
