import React from 'react';
import { safeHref, safeMediaSrc } from '../utils/safeUrl';

type CustomSectionData = {
  id: string;
  title: string;
  template?: 'text' | 'cards';
  heading?: string;
  text?: string;
  cards?: Array<{ title: string; text: string; image?: string }>;
  button?: { label: string; href: string };
};

type CustomSectionProps = {
  section: CustomSectionData;
};

const CustomSection: React.FC<CustomSectionProps> = ({ section }) => {
  if (!section) return null;

  const template = section.template || 'text';
  const heading = typeof section.heading === 'string' ? section.heading.trim() : '';

  return (
    <section id={section.id} className="custom-section">
      <div className="container">
        <h2 className="section-title">{section.title}</h2>
        <div className="custom-section-body">
          {template === 'cards' ? (
            <>
              {heading && <h3>{heading}</h3>}
              <div className="custom-cards-grid">
                {(section.cards || []).map((card, idx) => (
                  <div className="custom-card" key={`${section.id}-card-${idx}`}>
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
              <p>{section.text || 'Diese Sektion kann im Page Builder bearbeitet werden.'}</p>
              {section.button?.label && (
                <a href={safeHref(section.button.href) ?? '#contact'} className="btn btn-primary">
                  {section.button.label}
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
