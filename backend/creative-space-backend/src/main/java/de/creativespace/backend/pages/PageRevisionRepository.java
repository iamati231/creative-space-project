package de.creativespace.backend.pages;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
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

    /** The page's oldest revision: for a mirror page the one the Settings-to-Pages migration created. */
    Optional<PageRevision> findFirstByPageIdOrderByIdAsc(Long pageId);

    /** The newest revision of each of these pages; a page without any has no entry. */
    @Query("select r from PageRevision r where r.id in "
            + "(select max(n.id) from PageRevision n where n.pageId in :pageIds group by n.pageId)")
    List<PageRevision> findNewestOfPages(@Param("pageIds") Collection<Long> pageIds);

    /** Scoped lookup: a revision id that belongs to another page is simply "not found". */
    Optional<PageRevision> findByIdAndPageId(Long id, Long pageId);
}
