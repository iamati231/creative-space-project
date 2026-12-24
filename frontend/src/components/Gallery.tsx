import React, { useState, useEffect, useCallback, useRef } from 'react';
import { safeMediaSrc } from '../utils/safeUrl';
import { Editable } from '../sections/Editable';
import { useEditing } from '../sections/EditModeContext';
import { useEditableList } from '../sections/useEditableList';
import type { SectionProps } from '../sections/types';

const Gallery: React.FC<SectionProps<'gallery'>> = ({ content, variant, anchor = 'gallery' }) => {
  const { sectionTitle, images = [] } = content;
  const editing = useEditing();
  // No `newItem`: a new image would have no `src`, which has no editor.
  const list = useEditableList('images', images);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const openLightbox = useCallback((i: number, btn: HTMLButtonElement | null) => {
    triggerRef.current = btn;
    setLightboxIndex(i);
  }, []);

  const closeLightbox = useCallback(() => {
    setLightboxIndex(null);
    triggerRef.current?.focus();
  }, []);

  const prev = useCallback(() => setLightboxIndex(i => (i === null ? null : (i - 1 + images.length) % images.length)), [images.length]);
  const next = useCallback(() => setLightboxIndex(i => (i === null ? null : (i + 1) % images.length)), [images.length]);

  useEffect(() => {
    if (lightboxIndex !== null) closeRef.current?.focus();
  }, [lightboxIndex]);

  useEffect(() => {
    if (lightboxIndex === null) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeLightbox();
      else if (e.key === 'ArrowLeft') prev();
      else if (e.key === 'ArrowRight') next();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [lightboxIndex, closeLightbox, prev, next]);

  const grid = (
    <div className={variant === 'masonry' ? 'gallery-masonry' : 'gallery-grid'}>
      {images.map((img, i) => {
        // In the editor the images are no buttons: its controls must not sit inside one.
        const isLightbox = variant === 'lightbox' && !editing;
        return isLightbox ? (
          <button
            key={i}
            className="gallery-grid__item gallery-grid__item--btn"
            onClick={e => openLightbox(i, e.currentTarget)}
            aria-label={img.alt || `Bild ${i + 1} öffnen`}
          >
            <img src={safeMediaSrc(img.src)} alt={img.alt || ''} loading="lazy" />
          </button>
        ) : (
          <figure key={i} className="gallery-grid__item">
            <img src={safeMediaSrc(img.src)} alt={img.alt || ''} loading="lazy" />
            {list.controls(i)}
          </figure>
        );
      })}
    </div>
  );

  return (
    <section id={anchor} className={`gallery gallery--${variant}`}>
      <div className="container">
        {(sectionTitle || editing) && <h2 className="section-title"><Editable path="sectionTitle" placeholder="Abschnittstitel">{sectionTitle}</Editable></h2>}
        {grid}
      </div>

      {variant === 'lightbox' && lightboxIndex !== null && (
        <div
          className="gallery-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="Bildvorschau"
          onClick={e => { if (e.target === e.currentTarget) closeLightbox(); }}
        >
          <button ref={closeRef} className="gallery-lightbox__close" onClick={closeLightbox} aria-label="Schließen">×</button>
          <button className="gallery-lightbox__nav gallery-lightbox__nav--prev" onClick={prev} aria-label="Vorheriges Bild">‹</button>
          <img
            src={safeMediaSrc(images[lightboxIndex]?.src)}
            alt={images[lightboxIndex]?.alt || ''}
            className="gallery-lightbox__img"
          />
          <button className="gallery-lightbox__nav gallery-lightbox__nav--next" onClick={next} aria-label="Nächstes Bild">›</button>
        </div>
      )}
    </section>
  );
};

export default Gallery;
