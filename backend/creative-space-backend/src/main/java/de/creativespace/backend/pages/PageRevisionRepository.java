package de.creativespace.backend.pages;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;

interface PageRevisionRepository extends JpaRepository<PageRevision, Long> {

    /**
     * Bulk delete of every revision of the pages the Settings migration owns. The pages' pointer FKs are
     * deferred, so this may run before the pages themselves are deleted in the same transaction.
     */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from PageRevision r where r.pageId in (select p.id from Page p where p.legacyRef is not null)")
    void deleteOfLegacyPages();

    List<PageRevision> findByPageIdOrderByIdDesc(Long pageId);

    /** Scoped lookup: a revision id that belongs to another page is simply "not found". */
    Optional<PageRevision> findByIdAndPageId(Long id, Long pageId);
}
