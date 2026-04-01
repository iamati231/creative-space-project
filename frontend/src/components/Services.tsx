import React from 'react';
import { useContent } from '../context/ContentContext';

const Services: React.FC = () => {
  const content = useContent() as any;
  const { sectionTitle, items = [] } = content.services || {};

  return (
    <section id="services" className="services">
      <div className="container">
        <h2 className="section-title" data-aos="fade-right">{sectionTitle}</h2>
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
      </div>
    </section>
  );
};

export default Services;
