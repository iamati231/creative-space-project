import React from 'react';
import { safeHref, safeMediaSrc } from '../utils/safeUrl';
import { Editable } from '../sections/Editable';
import { useEditing } from '../sections/EditModeContext';
import { useEditableList } from '../sections/useEditableList';
import { LinkTarget } from '../sections/LinkTarget';
import type { SectionProps } from '../sections/types';

const CustomSection: React.FC<SectionProps<'custom'>> = ({ content, variant, anchor }) => {
  const editing = useEditing();
  const heading = typeof content.heading === 'string' ? content.heading.trim() : '';
  const cards = content.cards || [];
  const cardList = useEditableList('cards', cards, () => ({ title: '', text: '' }));
  const { button } = content;
  const headingEl = (heading || editing) && <h3><Editable path="heading" placeholder="Überschrift">{heading}</Editable></h3>;

  return (
    <section id={anchor} className="custom-section">
      <div className="container">
        <h2 className="section-title"><Editable path="title" placeholder="Abschnittstitel">{content.title}</Editable></h2>
        <div className="custom-section-body">
          {variant === 'cards' ? (
            <>
              {headingEl}
              <div className="custom-cards-grid">
                {cards.map((card, idx) => (
                  <div className="custom-card" key={`${anchor}-card-${idx}`}>
                    {safeMediaSrc(card.image) && <img src={safeMediaSrc(card.image)} alt={card.title || `Karte ${idx + 1}`} className="custom-card-image" />}
                    <h4><Editable path={`cards.${idx}.title`} placeholder="Kartentitel">{card.title}</Editable></h4>
                    <p><Editable path={`cards.${idx}.text`} placeholder="Kartentext">{card.text}</Editable></p>
                    {cardList.controls(idx)}
                  </div>
                ))}
              </div>
              {cardList.add}
            </>
          ) : (
            <>
              {headingEl}
              <p><Editable path="text" placeholder="Textinhalt">{content.text || 'Diese Sektion kann im Page Builder bearbeitet werden.'}</Editable></p>
              {(button?.label || (editing && button)) && (
                <a href={safeHref(button?.href) ?? '#contact'} className="btn btn-primary">
                  <Editable path="button.label" placeholder="Button">{button?.label}</Editable>
                </a>
              )}
              {button && <LinkTarget path="button.href" value={button.href} name="Button" whenEmpty="Ohne Ziel führt der Button zu #contact." />}
            </>
          )}
        </div>
      </div>
    </section>
  );
};

export default CustomSection;
