import React from 'react';
import { useContent } from '../context/ContentContext';

const About: React.FC = () => {
  const content = useContent() as any;
  const { sectionTitle, heading, paragraphs = [], stats = [], badge, button, image } = content.about || {};

  return (
    <section id="about" className="about">
      <div className="container">
        <h2 className="section-title" data-aos="fade-right">{sectionTitle}</h2>

        <div className="about-content">
          <div className="about-text about-card" data-aos="fade-right" data-aos-delay="100">
            <h3>{heading}</h3>
            {paragraphs.map((p: string, i: number) => (
              <p key={i}>{p}</p>
            ))}

            <div className="about-stats">
              {stats.map((stat: any, i: number) => (
                <div key={i} className="stat-item">
                  <span className="stat-value">{stat.value}</span>
                  <span className="stat-label">{stat.label}</span>
                </div>
              ))}
            </div>

            <a href={button?.href} className="btn btn-primary">
              {button?.label}
            </a>
          </div>

          <div className="about-image about-media-card" data-aos="fade-left" data-aos-delay="200">
            <img src={image?.src} alt={image?.alt} className="about-image-main" />
            <div className="about-badge">{badge}</div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default About;
