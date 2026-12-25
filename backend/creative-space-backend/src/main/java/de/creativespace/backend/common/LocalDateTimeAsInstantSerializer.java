package de.creativespace.backend.common;

import org.springframework.boot.jackson.JacksonComponent;
import tools.jackson.core.JsonGenerator;
import tools.jackson.databind.SerializationContext;
import tools.jackson.databind.ValueSerializer;

import java.time.LocalDateTime;
import java.time.ZoneId;

/**
 * Every timestamp the API sends carries an offset: a browser reads a string without one as its own local time.
 * The entities hold {@code LocalDateTime} values of the server's zone (UTC in Docker, the host's zone in a
 * native run), so that zone is applied here and the stored rows stay as they are.
 */
@JacksonComponent
public class LocalDateTimeAsInstantSerializer extends ValueSerializer<LocalDateTime> {

    @Override
    public void serialize(LocalDateTime value, JsonGenerator generator, SerializationContext context) {
        generator.writeString(value.atZone(ZoneId.systemDefault()).toInstant().toString());
    }
}
