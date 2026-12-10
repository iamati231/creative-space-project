package de.creativespace.backend.pages;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** What the audit keeps in memory for the old revisions of one page and one rule: the same however long the history is. */
class PageContentAuditTest {

    private static final String PROBLEM = "/0/type: unbekannter Typ 'carousel'";

    @Test
    void history_keepsTheFirstRevisionsAsText_andOnlyCountsTheRest() {
        PageContentAudit.History history = new PageContentAudit.History();

        for (long revision = 100_000; revision > 0; revision--) {   // newest first, the way the audit reads them
            history.add(revision, PROBLEM);
        }

        assertEquals(3, history.kept(), "what is held as text does not grow with the history");
        assertEquals(100_000, history.total(), "the total is counted apart from what is held");
        String message = history.message();
        assertTrue(message.startsWith("Revision 100000: " + PROBLEM + "; Revision 99999: " + PROBLEM + "; Revision 99998: " + PROBLEM + "; "), message);
        assertTrue(message.endsWith("99997 weitere Revisionen"), message);
        assertFalse(message.contains("Revision 99997"), message);
    }

    @Test
    void history_upToTheLimit_namesEveryRevision_andSaysNothingMore() {
        PageContentAudit.History history = new PageContentAudit.History();
        history.add(9, PROBLEM);
        history.add(5, PROBLEM);
        history.add(2, PROBLEM);

        assertEquals(3, history.kept());
        assertEquals(3, history.total());
        assertEquals("Revision 9: " + PROBLEM + "; Revision 5: " + PROBLEM + "; Revision 2: " + PROBLEM, history.message());
    }
}
