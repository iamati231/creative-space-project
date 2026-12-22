import React from 'react';
import type { SectionProps } from '../sections/types';

const Timeline: React.FC<SectionProps<'timeline'>> = ({ content, anchor = 'timeline' }) => {
  const { sectionTitle, items = [] } = content;
  return (
    <section id={anchor} className="timeline">
      <div className="container">
        {sectionTitle && <h2 className="section-title">{sectionTitle}</h2>}
        <ol className="timeline__list">
          {items.map((item, i) => (
            <li key={i} className="timeline__item">
              <div className="timeline__marker" aria-hidden="true" />
              <div className="timeline__content">
                {item.date && <time className="timeline__date">{item.date}</time>}
                {item.title && <h3 className="timeline__title">{item.title}</h3>}
                {item.text && <p className="timeline__text">{item.text}</p>}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
};

export default Timeline;
