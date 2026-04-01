package de.creativespace.backend.translations;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;
import java.util.Optional;

@Repository
public interface TranslationRepository extends JpaRepository<Translation, Long> {
    List<Translation> findByLangCode(String langCode);
    List<Translation> findByKeyAndLangCode(String key, String langCode);
    Optional<Translation> findByKeyAndLangCodeEquals(String key, String langCode);
    List<Translation> findByCategory(String category);
    List<Translation> findByCategoryAndLangCode(String category, String langCode);
    void deleteByKeyAndLangCode(String key, String langCode);
}
