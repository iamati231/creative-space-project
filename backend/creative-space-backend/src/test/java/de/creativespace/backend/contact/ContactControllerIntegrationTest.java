package de.creativespace.backend.contact;

import de.creativespace.backend.AbstractIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Submits the public contact form (no auth required - see SecurityConfig) and checks a Contact
 * row actually lands in Postgres via the real ContactService/ContactRepository, not just that
 * the endpoint returns 200.
 */
class ContactControllerIntegrationTest extends AbstractIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ContactRepository contactRepository;

    @Test
    void submitContact_persistsContactRow() throws Exception {
        long before = contactRepository.count();
        String email = "ada+" + System.nanoTime() + "@example.com";

        mockMvc.perform(multipart("/api/contact")
                        .param("name", "Ada Lovelace")
                        .param("email", email)
                        .param("subject", "Integration test")
                        .param("message", "Does this persist to the database?"))
                .andExpect(status().isOk());

        assertEquals(before + 1, contactRepository.count());

        List<Contact> all = contactRepository.findAll();
        Optional<Contact> saved = all.stream().filter(c -> email.equals(c.getEmail())).findFirst();
        assertTrue(saved.isPresent(), "submitted contact must be persisted");
        assertEquals("Ada Lovelace", saved.get().getName());
        assertEquals("Does this persist to the database?", saved.get().getMessage());
    }
}
