package de.creativespace.backend.pages;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

interface PageRepository extends JpaRepository<Page, Long> {

    Optional<Page> findByActiveSlug(String activeSlug);

    Optional<Page> findByPreviousSlug(String previousSlug);

    boolean existsByActiveSlug(String activeSlug);

    List<Page> findByLegacyRefIsNotNullOrderById();

    long countByLegacyRefIsNotNull();

    /** Bulk delete, to run after {@link PageRevisionRepository#deleteOfLegacyPages()}: a revision references its page. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from Page p where p.legacyRef is not null")
    void deleteLegacyPages();

    /** SELECT ... FOR UPDATE: blocks until a concurrent write to this page has committed, then reads its result. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from Page p where p.id = :id")
    Optional<Page> findByIdForUpdate(@Param("id") Long id);

    /** Early, friendly check; the partial unique index pages_active_slug_idx stays authoritative. */
    @Query("select count(p) > 0 from Page p where p.activeSlug = :slug and p.id <> :id")
    boolean existsOtherWithActiveSlug(@Param("slug") String slug, @Param("id") Long id);

    /** Early, friendly check; the partial unique index pages_active_home_idx stays authoritative. */
    @Query("select count(p) > 0 from Page p where p.activeIsHome = true and p.id <> :id")
    boolean existsOtherActiveHome(@Param("id") Long id);
}
