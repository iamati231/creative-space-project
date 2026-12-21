import React from 'react';
import { safeHref } from '../utils/safeUrl';
import type { SectionProps } from '../sections/types';

const Cta: React.FC<SectionProps<'cta'>> = ({ content, anchor = 'cta' }) => {
  const { sectionTitle, heading, text, button } = content;
  return (
    <section id={anchor} className="cta-banner">
      <div className="container cta-banner__inner">
        {sectionTitle && <p className="cta-banner__label">{sectionTitle}</p>}
        {heading && <h2 className="cta-banner__heading">{heading}</h2>}
        {text && <p className="cta-banner__text">{text}</p>}
        {button?.href && (
          <a href={safeHref(button.href)} className="btn btn--primary cta-banner__btn">
            {button.label || button.href}
          </a>
        )}
      </div>
    </section>
  );
};

export default Cta;
