import React from 'react';
import { safeMediaSrc } from '../utils/safeUrl';
import type { SectionProps } from '../sections/types';

const Testimonials: React.FC<SectionProps<'testimonials'>> = ({ content, variant, anchor = 'testimonials' }) => {
  const { sectionTitle, items = [] } = content;

  if (variant === 'featured') {
    const [first, ...rest] = items;
    return (
      <section id={anchor} className="testimonials testimonials--featured">
        <div className="container">
          {sectionTitle && <h2 className="section-title">{sectionTitle}</h2>}
          {first && (
            <blockquote className="testimonials-featured__quote">
              <p className="testimonials-featured__text">{first.text}</p>
              <footer className="testimonials-featured__author">
                {first.image && <img src={safeMediaSrc(first.image)} alt="" className="testimonials-featured__img" aria-hidden="true" />}
                <cite>{first.author}</cite>
              </footer>
            </blockquote>
          )}
          {rest.length > 0 && (
            <div className="testimonials-grid">
              {rest.map((item, i) => (
                <blockquote key={i} className="testimonial-card">
                  <p>{item.text}</p>
                  <footer>
                    {item.image && <img src={safeMediaSrc(item.image)} alt="" aria-hidden="true" />}
                    <cite>{item.author}</cite>
                  </footer>
                </blockquote>
              ))}
            </div>
          )}
        </div>
      </section>
    );
  }

  // grid (default)
  return (
    <section id={anchor} className="testimonials testimonials--grid">
      <div className="container">
        {sectionTitle && <h2 className="section-title">{sectionTitle}</h2>}
        <div className="testimonials-grid">
          {items.map((item, i) => (
            <blockquote key={i} className="testimonial-card">
              <p>{item.text}</p>
              <footer>
                {item.image && <img src={safeMediaSrc(item.image)} alt="" aria-hidden="true" />}
                <cite>{item.author}</cite>
              </footer>
            </blockquote>
          ))}
        </div>
      </div>
    </section>
  );
};

export default Testimonials;
