package de.creativespace.backend.settings;

import de.creativespace.backend.AbstractIntegrationTest;
import de.creativespace.backend.common.UrlSafety;
import de.creativespace.backend.translations.Translation;
import de.creativespace.backend.translations.TranslationService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

/**
 * The URL checks go by the name of a field ({@link UrlSafety#contextOfField}), so a URL in a field with a name nobody
 * thought of would be stored and rendered unchecked on the backend. This reads the content the application seeds
 * (settings and translations, as the database holds them after the seeders ran) and fails for every value that looks
 * like a URL and is in a field that is not checked. When a seed gets a new kind of URL field, this is the test that
 * says UrlSafety has to learn its name.
 */
class UrlSafetySeedCoverageIntegrationTest extends AbstractIntegrationTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    /**
     * Absolute and relative addresses, mailto and tel links: free text with a colon in it is not. An anchor ({@code #hero})
     * is left out: it cannot run anything, and a colour ({@code #ff0000}) looks the same.
     */
    private static final Pattern LOOKS_LIKE_A_URL = Pattern.compile(
            "^(https?://\\S+|mailto:\\S+|tel:\\S+|//\\S+|/[A-Za-z0-9_.~-]\\S*)$", Pattern.CASE_INSENSITIVE);

    @Autowired
    private SettingsService settingsService;

    @Autowired
    private TranslationService translationService;

    @Test
    void everySeededValueThatLooksLikeAUrl_isInAFieldThatIsChecked() {
        List<String> unchecked = new ArrayList<>();
        int seen = 0;
        for (AppSetting setting : settingsService.findAll()) {
            if (!setting.getKey().startsWith("test.")) { // what other tests leave behind is not a seed
                seen += collect("setting " + setting.getKey(), withoutDraftSuffix(setting.getKey()), setting.getValue(), unchecked);
            }
        }
        for (Translation translation : translationService.getAllTranslations()) {
            if (!translation.getKey().startsWith("test.")) {
                seen += collect("translation " + translation.getKey() + " (" + translation.getLangCode() + ")", translation.getKey(),
                        translation.getValue(), unchecked);
            }
        }

        assertFalse(seen == 0, "the seeded content has URLs, or this test looks at nothing");
        assertEquals(List.of(), unchecked, "a seeded URL is in a field that UrlSafety does not check: teach it the name");
    }

    private static String withoutDraftSuffix(String key) {
        return key.endsWith(".draft") ? key.substring(0, key.length() - ".draft".length()) : key;
    }

    /** Adds the URLs of this value that no check covers to {@code unchecked}, returns how many URLs the value has. */
    private static int collect(String label, String key, String value, List<String> unchecked) {
        if (value == null) {
            return 0;
        }
        List<String> owners = new ArrayList<>(List.of(key.split("\\.")));
        JsonNode json = structured(value);
        if (json != null) {
            return walk(json, owners, label, "", unchecked);
        }
        String name = owners.remove(owners.size() - 1);
        if (!LOOKS_LIKE_A_URL.matcher(value.trim()).matches()) {
            return 0;
        }
        if (UrlSafety.contextOfField(owners, name) == null) {
            unchecked.add(label);
        }
        return 1;
    }

    private static int walk(JsonNode node, List<String> owners, String label, String pointer, List<String> unchecked) {
        int seen = 0;
        if (node.isObject()) {
            for (Map.Entry<String, JsonNode> property : node.properties()) {
                String where = pointer + "/" + property.getKey();
                if (property.getValue().isString()) {
                    if (LOOKS_LIKE_A_URL.matcher(property.getValue().stringValue().trim()).matches()) {
                        seen++;
                        if (UrlSafety.contextOfField(owners, property.getKey()) == null) {
                            unchecked.add(label + " " + where);
                        }
                    }
                } else {
                    owners.add(property.getKey());
                    seen += walk(property.getValue(), owners, label, where, unchecked);
                    owners.remove(owners.size() - 1);
                }
            }
        } else if (node.isArray()) {
            for (int i = 0; i < node.size(); i++) {
                JsonNode item = node.get(i);
                if (item.isString() && LOOKS_LIKE_A_URL.matcher(item.stringValue().trim()).matches()) {
                    seen++;
                    unchecked.add(label + " " + pointer + "/" + i + " (a URL that is an item of a list has no field name: UrlSafety does not walk it)");
                } else {
                    seen += walk(item, owners, label, pointer + "/" + i, unchecked);
                }
            }
        }
        return seen;
    }

    private static JsonNode structured(String value) {
        String text = value.trim();
        if (!(text.startsWith("{") || text.startsWith("["))) {
            return null;
        }
        try {
            JsonNode node = JSON.readTree(text);
            return node != null && (node.isObject() || node.isArray()) ? node : null;
        } catch (JacksonException e) {
            return null;
        }
    }
}
