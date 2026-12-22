import React from 'react';
import type { SectionProps } from '../sections/types';

const RichText: React.FC<SectionProps<'rich-text'>> = ({ content, anchor = 'rich-text' }) => {
  const { sectionTitle, content: body } = content;
  return (
    <section id={anchor} className="rich-text">
      <div className="container rich-text__inner">
        {sectionTitle && <h2 className="section-title">{sectionTitle}</h2>}
        {body && <div className="rich-text__body">{body}</div>}
      </div>
    </section>
  );
};

export default RichText;
