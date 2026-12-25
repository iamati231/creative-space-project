import React, { useEffect, useRef } from 'react';
import { ADDABLE_TYPES, definitionOf } from '../../sections/registry';
import type { SectionType } from '../../sections/schema';
import SectionThumbnail from './SectionThumbnail';

const TYPE_NAMES: Partial<Record<SectionType, string>> = {
  hero: 'Hero',
  about: 'Über uns',
  services: 'Leistungen',
  portfolio: 'Portfolio',
  blog: 'Blog',
  contact: 'Kontakt',
  custom: 'Eigener Inhalt',
  gallery: 'Galerie',
  'rich-text': 'Text',
  cta: 'Handlungsaufruf',
  timeline: 'Zeitleiste',
  testimonials: 'Kundenstimmen',
  faq: 'Häufige Fragen',
};

// Their pictures have no field in the editor yet, so a new one stays empty.
const NO_PICTURES: SectionType[] = ['portfolio', 'gallery'];

/** A held Enter repeats, and on a button every repeat is a click: the library would open and close for as long as the key is down. */
export function ignoreHeldEnter(event: React.KeyboardEvent) {
  if (event.key === 'Enter' && event.repeat) event.preventDefault();
}

/**
 * The section library (#47): every variant of every type that can be added, drawn with the content a new section starts with, in a modal
 * dialog, which keeps the focus and closes on Escape. It is mounted only while open: its tiles repeat element ids of real sections.
 */
export default function SectionLibraryPanel({ hasContact, onChoose, onClose }: {
  hasContact: boolean;
  onChoose: (type: SectionType, variant: string) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // StrictMode runs this twice.
    if (!dialog.current!.open) dialog.current!.showModal();
    closeButton.current!.focus();
  }, []);

  return (
    <dialog ref={dialog} className="pe-library" aria-labelledby="pe-library-title" onClose={onClose} onKeyDown={ignoreHeldEnter}>
      <div className="pe-library-head">
        <h2 id="pe-library-title">Section hinzufügen</h2>
        <button ref={closeButton} type="button" onClick={onClose}>
          Schließen
        </button>
      </div>
      <div className="pe-library-list">
        {ADDABLE_TYPES.map((type) => {
          // The contact form has fixed element ids: a page holds one only.
          if (type === 'contact' && hasContact) return <p key={type} className="pe-library-note">Kontakt: Die Seite hat schon ein Kontaktformular.</p>;
          const { allowedVariants, defaultContent } = definitionOf(type)!;
          const noteId = NO_PICTURES.includes(type) ? `pe-library-note-${type}` : undefined;
          return (
            <div key={type} className="pe-library-group">
              <h3>{TYPE_NAMES[type]}</h3>
              {noteId && <p id={noteId} className="pe-library-note">Bilder lassen sich im Editor noch nicht hinzufügen; die neue Section bleibt leer.</p>}
              <div className="pe-library-tiles">
                {allowedVariants.map((variant) => (
                  <div key={variant} className="pe-tile">
                    <SectionThumbnail type={type} variant={variant} content={defaultContent(variant)} />
                    {/* Beside the picture, not around it: sections have buttons and a form of their own. */}
                    <button
                      type="button"
                      aria-describedby={noteId}
                      // The whole tile: the browser brings only the button into view, which going back leaves the picture above the list.
                      onFocus={({ currentTarget }) => currentTarget.parentElement!.scrollIntoView({ block: 'nearest' })}
                      onClick={() => onChoose(type, variant)}
                    >
                      {TYPE_NAMES[type]} – {variant}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </dialog>
  );
}
