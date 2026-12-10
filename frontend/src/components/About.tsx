import React from 'react';
import ResponsiveImage from './ResponsiveImage';
import { safeHref } from '../utils/safeUrl';
import type { SectionProps } from '../sections/types';

const About: React.FC<SectionProps<'about'>> = ({ content, anchor = 'about' }) => {
  const { sectionTitle, heading, paragraphs = [], stats = [], badge, button, image } = content;

  return (
    <section id={anchor} className="about">
      <div className="container">
        <div className="about-content">
          <div className="about-text" data-aos="fade-right" data-aos-delay="100">
            <h2 className="section-title">{sectionTitle}</h2>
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

            <a href={safeHref(button?.href) ?? '#'} className="btn btn-primary">
              {button?.label || 'Mehr erfahren'}
            </a>
          </div>

          <div className="about-image" data-aos="fade-left" data-aos-delay="200">
            <ResponsiveImage
              src={image?.src}
              alt={image?.alt || heading || ''}
              aspectRatio="3 / 2"
              className="about-image-main"
            />
            <div className="about-badge">{badge}</div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default About;
