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
