import React from 'react';
import { Editable } from '../sections/Editable';
import { useEditing } from '../sections/EditModeContext';
import { useEditableList } from '../sections/useEditableList';
import type { SectionProps } from '../sections/types';

const Timeline: React.FC<SectionProps<'timeline'>> = ({ content, anchor = 'timeline' }) => {
  const { sectionTitle, items = [] } = content;
  const editing = useEditing();
  const list = useEditableList('items', items, () => ({ title: '', text: '', date: '' }));
  return (
    <section id={anchor} className="timeline">
      <div className="container">
        {(sectionTitle || editing) && <h2 className="section-title"><Editable path="sectionTitle" placeholder="Abschnittstitel">{sectionTitle}</Editable></h2>}
        <ol className="timeline__list">
          {items.map((item, i) => (
            <li key={i} className="timeline__item">
              <div className="timeline__marker" aria-hidden="true" />
              <div className="timeline__content">
                {(item.date || editing) && <time className="timeline__date"><Editable path={`items.${i}.date`} placeholder="Datum">{item.date}</Editable></time>}
                {(item.title || editing) && <h3 className="timeline__title"><Editable path={`items.${i}.title`} placeholder="Eintragstitel">{item.title}</Editable></h3>}
                {(item.text || editing) && <p className="timeline__text"><Editable path={`items.${i}.text`} placeholder="Eintragstext">{item.text}</Editable></p>}
                {list.controls(i)}
              </div>
            </li>
          ))}
        </ol>
        {list.add}
      </div>
    </section>
  );
};

export default Timeline;
