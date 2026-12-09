package de.creativespace.backend.pages;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

interface PageRevisionRepository extends JpaRepository<PageRevision, Long> {

    List<PageRevision> findByPageIdOrderByIdDesc(Long pageId);

    /** Scoped lookup: a revision id that belongs to another page is simply "not found". */
    Optional<PageRevision> findByIdAndPageId(Long id, Long pageId);
}
