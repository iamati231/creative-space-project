import React from 'react';
import { safeHref, safeMediaSrc } from '../utils/safeUrl';
import type { SectionProps } from '../sections/types';

const CustomSection: React.FC<SectionProps<'custom'>> = ({ content, variant, anchor }) => {
  const heading = typeof content.heading === 'string' ? content.heading.trim() : '';

  return (
    <section id={anchor} className="custom-section">
      <div className="container">
        <h2 className="section-title">{content.title}</h2>
        <div className="custom-section-body">
          {variant === 'cards' ? (
            <>
              {heading && <h3>{heading}</h3>}
              <div className="custom-cards-grid">
                {(content.cards || []).map((card, idx) => (
                  <div className="custom-card" key={`${anchor}-card-${idx}`}>
                    {safeMediaSrc(card.image) && <img src={safeMediaSrc(card.image)} alt={card.title || `Karte ${idx + 1}`} className="custom-card-image" />}
                    <h4>{card.title}</h4>
                    <p>{card.text}</p>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              {heading && <h3>{heading}</h3>}
              <p>{content.text || 'Diese Sektion kann im Page Builder bearbeitet werden.'}</p>
              {content.button?.label && (
                <a href={safeHref(content.button.href) ?? '#contact'} className="btn btn-primary">
                  {content.button.label}
                </a>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
};

export default CustomSection;
