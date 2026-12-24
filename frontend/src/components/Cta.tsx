import React from 'react';
import { safeHref } from '../utils/safeUrl';
import { Editable } from '../sections/Editable';
import { useEditing } from '../sections/EditModeContext';
import type { SectionProps } from '../sections/types';

const Cta: React.FC<SectionProps<'cta'>> = ({ content, anchor = 'cta' }) => {
  const { sectionTitle, heading, text, button } = content;
  const editing = useEditing();
  return (
    <section id={anchor} className="cta-banner">
      <div className="container cta-banner__inner">
        {(sectionTitle || editing) && <p className="cta-banner__label"><Editable path="sectionTitle" placeholder="Abschnittstitel">{sectionTitle}</Editable></p>}
        {(heading || editing) && <h2 className="cta-banner__heading"><Editable path="heading" placeholder="Überschrift">{heading}</Editable></h2>}
        {(text || editing) && <p className="cta-banner__text"><Editable path="text" placeholder="Textinhalt">{text}</Editable></p>}
        {button?.href && (
          <a href={safeHref(button.href)} className="btn btn--primary cta-banner__btn">
            <Editable path="button.label" placeholder="Button">{button.label || button.href}</Editable>
          </a>
        )}
      </div>
    </section>
  );
};

export default Cta;
