import React from 'react';
import SectionStatus from './SectionStatus';
import { Editable } from '../sections/Editable';
import { useEditableList } from '../sections/useEditableList';
import type { SectionProps } from '../sections/types';

/**
 * Services in four layouts. All share the same content (sectionTitle + items with icon, title, text).
 *   default  Card grid — existing layout, one card per service, auto-fit columns.
 *   bento    Asymmetric grid: first item spans two rows as a feature card; others fill the remaining cells.
 *   list     Horizontal rows: icon on the left, title + text on the right; compact reading flow.
 *   split    Alternating two-column layout per item, DOM order = visual order (no CSS reorder).
 */
const Services: React.FC<SectionProps<'services'>> = ({ content, variant, loading: isLoading, anchor = 'services' }) => {
  const { sectionTitle, items = [] } = content;
  const list = useEditableList('items', items, () => ({ icon: '', title: '', text: '' }));

  const heading = <h2 className="section-title" data-aos="fade-right"><Editable path="sectionTitle" placeholder="Abschnittstitel">{sectionTitle}</Editable></h2>;
  const status = (
    <SectionStatus
      loading={Boolean(isLoading)}
      empty={!isLoading && items.length === 0}
      emptyLabel="Noch keine Leistungen hinterlegt."
    />
  );
  // The texts and controls of one item, the same in every layout: in the flex rows they sit in the text column.
  const texts = (service: any, index: number) => (
    <>
      <h3><Editable path={`items.${index}.title`} placeholder="Leistungstitel">{service.title}</Editable></h3>
      <p><Editable path={`items.${index}.text`} placeholder="Leistungstext">{service.text}</Editable></p>
      {list.controls(index)}
    </>
  );

  if (variant === 'bento') {
    return (
      <section id={anchor} className="services">
        <div className="container">
          {heading}
          {items.length === 0 ? status : (
            <div className="services-bento__grid">
              {items.map((service: any, index: number) => (
                <div
                  key={index}
                  className={index === 0 ? 'service-card services-bento__feature' : 'service-card'}
                  data-aos="fade-up"
                  data-aos-delay={service.delay}
                >
                  <i className={service.icon}></i>
                  {texts(service, index)}
                </div>
              ))}
            </div>
          )}
          {list.add}
        </div>
      </section>
    );
  }

  if (variant === 'list') {
    return (
      <section id={anchor} className="services">
        <div className="container">
          {heading}
          {items.length === 0 ? status : (
            <ul className="services-list__items">
              {items.map((service: any, index: number) => (
                <li key={index} className="services-list__item" data-aos="fade-up" data-aos-delay={service.delay}>
                  <i className={service.icon} aria-hidden="true"></i>
                  <div>{texts(service, index)}</div>
                </li>
              ))}
            </ul>
          )}
          {list.add}
        </div>
      </section>
    );
  }

  if (variant === 'split') {
    return (
      <section id={anchor} className="services">
        <div className="container">
          {heading}
          {items.length === 0 ? status : (
            <ul className="services-split__list">
              {items.map((service: any, index: number) => {
                // DOM order = visual order: odd items have icon first, text second (icon on the left visually).
                const isOdd = index % 2 === 1;
                const icon = <div className="services-split__icon"><i className={service.icon} aria-hidden="true"></i></div>;
                const text = <div className="services-split__text">{texts(service, index)}</div>;
                return (
                  <li key={index} className="services-split__item" data-aos="fade-up" data-aos-delay={service.delay}>
                    {isOdd ? <>{icon}{text}</> : <>{text}{icon}</>}
                  </li>
                );
              })}
            </ul>
          )}
          {list.add}
        </div>
      </section>
    );
  }

  // default: card grid
  return (
    <section id={anchor} className="services">
      <div className="container">
        {heading}
        {status}
        {!isLoading && items.length > 0 && (
          <div className="services-grid">
            {items.map((service: any, index: number) => (
              <div
                key={index}
                className="service-card"
                data-aos="fade-up"
                data-aos-delay={service.delay}
              >
                <i className={service.icon}></i>
                {texts(service, index)}
              </div>
            ))}
          </div>
        )}
        {list.add}
      </div>
    </section>
  );
};

export default Services;
