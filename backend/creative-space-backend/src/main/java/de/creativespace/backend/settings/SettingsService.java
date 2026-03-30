package de.creativespace.backend.settings;

import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Service
public class SettingsService {

    private final AppSettingRepository repository;

    public SettingsService(AppSettingRepository repository) {
        this.repository = repository;
    }

    /** Wert lesen – fällt auf defaultValue zurück wenn Key nicht existiert */
    public String get(String key, String defaultValue) {
        return repository.findById(key)
                .map(AppSetting::getValue)
                .orElse(defaultValue);
    }

    /** Wert setzen oder aktualisieren */
    public AppSetting set(String key, String value) {
        AppSetting setting = repository.findById(key).orElseGet(() -> {
            AppSetting s = new AppSetting();
            s.setKey(key);
            return s;
        });
        setting.setValue(value);
        setting.setUpdatedAt(LocalDateTime.now());
        return repository.save(setting);
    }

    /** Nur anlegen wenn Key noch nicht existiert (für Seeding) */
    public void initIfAbsent(String key, String value, String category, String description) {
        if (!repository.existsById(key)) {
            AppSetting s = new AppSetting();
            s.setKey(key);
            s.setValue(value);
            s.setCategory(category);
            s.setDescription(description);
            repository.save(s);
        }
    }

    public List<AppSetting> findAll() {
        return repository.findAll();
    }

    public List<AppSetting> findByCategory(String category) {
        return repository.findByCategory(category);
    }

    /** Kompakte Map: key → value (z. B. für Frontend-Response) */
    public Map<String, String> toMap(String category) {
        return findByCategory(category).stream()
                .collect(Collectors.toMap(AppSetting::getKey, AppSetting::getValue));
    }
}
