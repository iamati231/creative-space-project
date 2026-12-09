package de.creativespace.backend.common;

import org.hibernate.type.descriptor.WrapperOptions;
import org.hibernate.type.descriptor.java.JavaType;
import org.hibernate.type.format.FormatMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * Hibernate's JSON mapping ({@code @JdbcTypeCode(SqlTypes.JSON)}) on Jackson 3, the Jackson of Spring
 * Boot 4's web layer. Hibernate 7.2 only ships a Jackson 2 mapper, with which a Jackson 3
 * {@code JsonNode} would be written as a bean instead of as the document it holds. Sharing one node type
 * means a document is parsed once at the HTTP edge, and the same tree is what gets written to jsonb and
 * back into the response. Registered through {@code hibernate.type.json_format_mapper} in
 * application.properties.
 */
public class Jackson3JsonFormatMapper implements FormatMapper {

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    @Override
    public <T> T fromString(CharSequence source, JavaType<T> javaType, WrapperOptions options) {
        return MAPPER.readValue(source.toString(), MAPPER.constructType(javaType.getJavaType()));
    }

    @Override
    public <T> String toString(T value, JavaType<T> javaType, WrapperOptions options) {
        return MAPPER.writerFor(MAPPER.constructType(javaType.getJavaType())).writeValueAsString(value);
    }
}
