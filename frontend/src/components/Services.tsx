import React from 'react';
import SectionStatus from './SectionStatus';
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

  const heading = <h2 className="section-title" data-aos="fade-right">{sectionTitle}</h2>;
  const status = (
    <SectionStatus
      loading={Boolean(isLoading)}
      empty={!isLoading && items.length === 0}
      emptyLabel="Noch keine Leistungen hinterlegt."
    />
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
                  <h3>{service.title}</h3>
                  <p>{service.text}</p>
                </div>
              ))}
            </div>
          )}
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
                  <div>
                    <h3>{service.title}</h3>
                    <p>{service.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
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
                const text = (
                  <div className="services-split__text">
                    <h3>{service.title}</h3>
                    <p>{service.text}</p>
                  </div>
                );
                return (
                  <li key={index} className="services-split__item" data-aos="fade-up" data-aos-delay={service.delay}>
                    {isOdd ? <>{icon}{text}</> : <>{text}{icon}</>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    );
  }

  // default: card grid
  return (
    <section id={anchor} className="services">
      <div className="container">
        {heading}
        <SectionStatus
          loading={false}
          empty={items.length === 0}
          emptyLabel="Noch keine Leistungen hinterlegt."
        />
        {items.length > 0 && (
          <div className="services-grid">
            {items.map((service: any, index: number) => (
              <div
                key={index}
                className="service-card"
                data-aos="fade-up"
                data-aos-delay={service.delay}
              >
                <i className={service.icon}></i>
                <h3>{service.title}</h3>
                <p>{service.text}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};

export default Services;
