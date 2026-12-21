import React, { useState, useRef, useCallback } from 'react';
import type { SectionProps } from '../sections/types';

const Faq: React.FC<SectionProps<'faq'>> = ({ content, variant, anchor = 'faq' }) => {
  const { sectionTitle, items = [] } = content;
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const toggle = useCallback((i: number) => {
    setOpenIndex(prev => (prev === i ? null : i));
  }, []);

  const handleKeyDown = useCallback((e: React.KeyboardEvent, i: number) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      buttonRefs.current[(i + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      buttonRefs.current[(i - 1 + items.length) % items.length]?.focus();
    }
  }, [items.length]);

  if (variant === 'split') {
    return (
      <section id={anchor} className="faq faq--split">
        <div className="container">
          {sectionTitle && <h2 className="section-title">{sectionTitle}</h2>}
          <div className="faq-split__layout">
            <ul className="faq-split__questions" role="list">
              {items.map((item, i) => (
                <li key={i}>
                  <button
                    ref={el => { buttonRefs.current[i] = el; }}
                    className={`faq-split__q-btn${openIndex === i ? ' is-active' : ''}`}
                    aria-expanded={openIndex === i}
                    onClick={() => toggle(i)}
                    onKeyDown={e => handleKeyDown(e, i)}
                  >
                    {item.question}
                  </button>
                </li>
              ))}
            </ul>
            <div className="faq-split__answer" role="region" aria-live="polite">
              {openIndex !== null && items[openIndex] && (
                <p>{items[openIndex].answer}</p>
              )}
            </div>
          </div>
        </div>
      </section>
    );
  }

  // accordion (default)
  return (
    <section id={anchor} className="faq faq--accordion">
      <div className="container">
        {sectionTitle && <h2 className="section-title">{sectionTitle}</h2>}
        <dl className="faq-accordion">
          {items.map((item, i) => {
            const isOpen = openIndex === i;
            const panelId = `${anchor}-panel-${i}`;
            return (
              <div key={i} className={`faq-accordion__item${isOpen ? ' is-open' : ''}`}>
                <dt>
                  <button
                    ref={el => { buttonRefs.current[i] = el; }}
                    id={`${anchor}-btn-${i}`}
                    className="faq-accordion__btn"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => toggle(i)}
                    onKeyDown={e => handleKeyDown(e, i)}
                  >
                    {item.question}
                    <span className="faq-accordion__icon" aria-hidden="true">{isOpen ? '−' : '+'}</span>
                  </button>
                </dt>
                <dd
                  id={panelId}
                  role="region"
                  aria-labelledby={`${anchor}-btn-${i}`}
                  hidden={!isOpen}
                >
                  <p>{item.answer}</p>
                </dd>
              </div>
            );
          })}
        </dl>
      </div>
    </section>
  );
};

export default Faq;
