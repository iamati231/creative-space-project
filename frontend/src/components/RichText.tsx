import React from 'react';
import { Editable } from '../sections/Editable';
import { useEditing } from '../sections/EditModeContext';
import type { SectionProps } from '../sections/types';

const RichText: React.FC<SectionProps<'rich-text'>> = ({ content, anchor = 'rich-text' }) => {
  const { sectionTitle, content: body } = content;
  const editing = useEditing();
  return (
    <section id={anchor} className="rich-text">
      <div className="container rich-text__inner">
        {(sectionTitle || editing) && <h2 className="section-title"><Editable path="sectionTitle" placeholder="Abschnittstitel">{sectionTitle}</Editable></h2>}
        {(body || editing) && <div className="rich-text__body"><Editable path="content" placeholder="Textinhalt" multiline>{body}</Editable></div>}
      </div>
    </section>
  );
};

export default RichText;
