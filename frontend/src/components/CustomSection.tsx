import React from 'react';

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
  /** Position index in the rendered block order — used to alternate background color. */
  sectionIndex?: number;
};

const CustomSection: React.FC<CustomSectionProps> = ({ section, sectionIndex }) => {
  if (!section) return null;

  const template = section.template || 'text';
  const heading = typeof section.heading === 'string' ? section.heading.trim() : '';
  // Even positions → section-alt (bg-color), odd positions → default (card-bg)
  const altClass = typeof sectionIndex === 'number' && sectionIndex % 2 === 0 ? ' section-alt' : '';

  return (
    <section id={section.id} className={`custom-section${altClass}`}>
      <div className="container">
        <h2 className="section-title">{section.title}</h2>
        <div className="custom-section-body">
          {template === 'cards' ? (
            <>
              {heading && <h3>{heading}</h3>}
              <div className="custom-cards-grid">
                {(section.cards || []).map((card, idx) => (
                  <div className="custom-card" key={`${section.id}-card-${idx}`}>
                    {card.image && <img src={card.image} alt={card.title || `Karte ${idx + 1}`} className="custom-card-image" />}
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
                <a href={section.button.href || '#contact'} className="btn btn-primary">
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
