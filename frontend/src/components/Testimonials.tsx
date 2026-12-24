import React from 'react';
import { safeMediaSrc } from '../utils/safeUrl';
import { Editable } from '../sections/Editable';
import { useEditing } from '../sections/EditModeContext';
import { useEditableList } from '../sections/useEditableList';
import type { SectionProps } from '../sections/types';

const Testimonials: React.FC<SectionProps<'testimonials'>> = ({ content, variant, anchor = 'testimonials' }) => {
  const { sectionTitle, items = [] } = content;
  const editing = useEditing();
  const list = useEditableList('items', items, () => ({ text: '', author: '' }));

  const heading = (sectionTitle || editing) && (
    <h2 className="section-title"><Editable path="sectionTitle" placeholder="Abschnittstitel">{sectionTitle}</Editable></h2>
  );
  const text = (i: number) => <Editable path={`items.${i}.text`} placeholder="Zitat">{items[i].text}</Editable>;
  const author = (i: number) => <Editable path={`items.${i}.author`} placeholder="Autor">{items[i].author}</Editable>;

  if (variant === 'featured') {
    const [first, ...rest] = items;
    return (
      <section id={anchor} className="testimonials testimonials--featured">
        <div className="container">
          {heading}
          {first && (
            <blockquote className="testimonials-featured__quote">
              <p className="testimonials-featured__text">{text(0)}</p>
              <footer className="testimonials-featured__author">
                {first.image && <img src={safeMediaSrc(first.image)} alt="" className="testimonials-featured__img" aria-hidden="true" />}
                <cite>{author(0)}</cite>
              </footer>
              {list.controls(0)}
            </blockquote>
          )}
          {rest.length > 0 && (
            <div className="testimonials-grid">
              {rest.map((item, i) => (
                <blockquote key={i} className="testimonial-card">
                  <p>{text(i + 1)}</p>
                  <footer>
                    {item.image && <img src={safeMediaSrc(item.image)} alt="" aria-hidden="true" />}
                    <cite>{author(i + 1)}</cite>
                  </footer>
                  {list.controls(i + 1)}
                </blockquote>
              ))}
            </div>
          )}
          {list.add}
        </div>
      </section>
    );
  }

  // grid (default)
  return (
    <section id={anchor} className="testimonials testimonials--grid">
      <div className="container">
        {heading}
        <div className="testimonials-grid">
          {items.map((item, i) => (
            <blockquote key={i} className="testimonial-card">
              <p>{text(i)}</p>
              <footer>
                {item.image && <img src={safeMediaSrc(item.image)} alt="" aria-hidden="true" />}
                <cite>{author(i)}</cite>
              </footer>
              {list.controls(i)}
            </blockquote>
          ))}
        </div>
        {list.add}
      </div>
    </section>
  );
};

export default Testimonials;
