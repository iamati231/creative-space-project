package de.creativespace.backend.translations;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;

@Repository
public interface LanguageRepository extends JpaRepository<Language, String> {
    List<Language> findByEnabled(Boolean enabled);
    Language findByIsDefault(Boolean isDefault);
}
