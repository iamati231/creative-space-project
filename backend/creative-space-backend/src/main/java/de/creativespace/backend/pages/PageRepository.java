package de.creativespace.backend.pages;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;

interface PageRepository extends JpaRepository<Page, Long> {

    Optional<Page> findByActiveSlug(String activeSlug);

    /** Early, friendly check; the partial unique index pages_active_slug_idx stays authoritative. */
    @Query("select count(p) > 0 from Page p where p.activeSlug = :slug and p.id <> :id")
    boolean existsOtherWithActiveSlug(@Param("slug") String slug, @Param("id") Long id);

    /** Early, friendly check; the partial unique index pages_active_home_idx stays authoritative. */
    @Query("select count(p) > 0 from Page p where p.activeIsHome = true and p.id <> :id")
    boolean existsOtherActiveHome(@Param("id") Long id);
}
