package de.creativespace.backend.contact;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
interface ContactRepository extends JpaRepository<Contact, Long> {
    List<Contact> findTop200ByOrderByCreatedAtDesc();
}
