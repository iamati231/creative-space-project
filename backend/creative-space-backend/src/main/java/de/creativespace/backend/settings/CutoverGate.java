package de.creativespace.backend.settings;

import java.util.List;

/**
 * The check in front of the cutover (#33). From {@code system.pages.cutover = true} on, the pages are the only copy
 * of the site content and nothing is rebuilt from the Settings any more, so the settings API refuses to switch the
 * flag on while this gate has objections. The implementation lives with the migration, which knows what a complete
 * copy is; the settings only ask. Switching it off (the way back) and writing it again while it is on are not gated.
 */
public interface CutoverGate {

    String KEY = "system.pages.cutover";

    /** The code of the blocker no operator action removes; the first words of its entry in {@link #blockers()}. */
    String TRANSLATION_PARITY_NOT_READY = "TRANSLATION_PARITY_NOT_READY";

    /**
     * Whether the pages are shown in every supported language the way the site shows them today. They are not (the page renderer draws
     * the German text only), and until the cutover ticket (24.3.1) has proven DOM and pixel parity for every language the cutover is
     * refused, whatever else is in place. This is a constant of the code on purpose: no setting, no parameter ({@code force},
     * {@code discardEdits}) and no way of writing the row switches it off. The ticket that does the cutover lifts it, in the same change
     * that proves the parity. The {@code test.fail()} guards of the E2E suite stay until then and are not evidence of parity.
     */
    boolean TRANSLATION_PARITY_READY = false;

    /** What the operator reads, and what a 409 lists. */
    String TRANSLATION_PARITY_BLOCKER = TRANSLATION_PARITY_NOT_READY + ": Die Website zeigt Übersetzungen, die Seiten werden aber noch "
            + "nicht in allen unterstützten Sprachen so dargestellt wie heute. Der Umstieg bleibt gesperrt, bis das Ticket für den "
            + "tatsächlichen Umstieg (24.3.1) die vollständige DOM- und Pixel-Parität für alle Sprachen nachgewiesen und diese Sperre "
            + "im Code aufgehoben hat; kein Schalter und kein Parameter (force, discardEdits) umgeht sie.";

    /** What stands in the way of the cutover right now, in words for the operator; empty when it may be switched on. */
    List<String> blockers();

    /** A write was refused because {@link #blockers()} is not empty; answered with 409 by the settings controller. */
    class Blocked extends RuntimeException {

        private final transient List<String> blockers;

        public Blocked(List<String> blockers) {
            super("Der Umstieg ist noch nicht möglich: " + blockers.size() + " Voraussetzung(en) fehlen.");
            this.blockers = List.copyOf(blockers);
        }

        public List<String> blockers() {
            return blockers;
        }
    }
}
