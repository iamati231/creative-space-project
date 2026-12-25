import React, { useState, useRef, useCallback } from 'react';
import { Editable } from '../sections/Editable';
import { useEditing } from '../sections/EditModeContext';
import { useEditableList } from '../sections/useEditableList';
import type { SectionProps } from '../sections/types';

const Faq: React.FC<SectionProps<'faq'>> = ({ content, variant, anchor = 'faq' }) => {
  const { sectionTitle, items = [] } = content;
  const editing = useEditing();
  const list = useEditableList('items', items, () => ({ question: '', answer: '' }));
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

  const heading = (sectionTitle || editing) && (
    <h2 className="section-title"><Editable path="sectionTitle" placeholder="Abschnittstitel">{sectionTitle}</Editable></h2>
  );
  const question = (i: number) => <Editable path={`items.${i}.question`} placeholder="Frage">{items[i].question}</Editable>;
  const answer = (i: number) => <Editable path={`items.${i}.answer`} placeholder="Antwort">{items[i].answer}</Editable>;

  if (variant === 'split') {
    return (
      <section id={anchor} className="faq faq--split">
        <div className="container">
          {heading}
          <div className="faq-split__layout">
            <ul className="faq-split__questions" role="list">
              {items.map((_, i) => (
                <li key={i}>
                  <button
                    ref={el => { buttonRefs.current[i] = el; }}
                    className={`faq-split__q-btn${openIndex === i ? ' is-active' : ''}`}
                    aria-expanded={openIndex === i || editing}
                    onClick={() => toggle(i)}
                    onKeyDown={e => handleKeyDown(e, i)}
                  >
                    {question(i)}
                  </button>
                  {list.controls(i)}
                </li>
              ))}
            </ul>
            {/* Not a live region while editing: typed text would be announced on every change. */}
            <div className="faq-split__answer" role="region" aria-live={editing ? undefined : 'polite'}>
              {editing
                ? items.map((_, i) => <p key={i}>{answer(i)}</p>)
                : openIndex !== null && items[openIndex] && <p>{items[openIndex].answer}</p>}
            </div>
          </div>
          {list.add}
        </div>
      </section>
    );
  }

  // accordion (default)
  return (
    <section id={anchor} className="faq faq--accordion">
      <div className="container">
        {heading}
        <dl className="faq-accordion">
          {items.map((_, i) => {
            const isOpen = openIndex === i;
            const panelId = `${anchor}-panel-${i}`;
            return (
              <div key={i} className={`faq-accordion__item${isOpen ? ' is-open' : ''}`}>
                <dt>
                  <button
                    ref={el => { buttonRefs.current[i] = el; }}
                    id={`${anchor}-btn-${i}`}
                    className="faq-accordion__btn"
                    aria-expanded={isOpen || editing}
                    aria-controls={panelId}
                    onClick={() => toggle(i)}
                    onKeyDown={e => handleKeyDown(e, i)}
                  >
                    {question(i)}
                    <span className="faq-accordion__icon" aria-hidden="true">{isOpen ? '−' : '+'}</span>
                  </button>
                  {list.controls(i)}
                </dt>
                <dd
                  id={panelId}
                  role="region"
                  aria-labelledby={`${anchor}-btn-${i}`}
                  hidden={!isOpen && !editing}
                >
                  <p>{answer(i)}</p>
                </dd>
              </div>
            );
          })}
        </dl>
        {list.add}
      </div>
    </section>
  );
};

export default Faq;
