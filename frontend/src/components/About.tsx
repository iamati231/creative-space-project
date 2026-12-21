import React from 'react';
import { useTranslation } from 'react-i18next';
import ResponsiveImage from './ResponsiveImage';
import { safeHref } from '../utils/safeUrl';
import { useContent } from '../context/ContentContext';
import type { SectionProps } from '../sections/types';

const About: React.FC<SectionProps<'about'>> = ({ content, variant, anchor = 'about' }) => {
  const { sectionTitle, heading, paragraphs = [], stats = [], badge, button, image } = content;
  const { langOf = () => 'de' } = useContent() as any;
  const { i18n } = useTranslation('ui');
  const uiLang = (i18n.resolvedLanguage || i18n.language || 'de').split('-')[0];
  const titleLang = langOf('content.about.sectionTitle');
  const headingLang = langOf('content.about.heading');
  const btnLang = langOf('content.about.button.label');
  const badgeLang = langOf('content.about.badge');

  const statsEl = stats.length > 0 && (
    <div className="about-stats">
      {stats.map((stat: any, i: number) => {
        const labelLang = langOf(`content.about.stats.${i}.label`);
        return (
          <div key={i} className="stat-item">
            <span className="stat-value">{stat.value}</span>
            <span className="stat-label" lang={labelLang !== uiLang ? labelLang : undefined}>{stat.label}</span>
          </div>
        );
      })}
    </div>
  );

  if (variant === 'editorial') {
    return (
      <section id={anchor} className="about about--editorial">
        <div className="container">
          <h2 className="section-title" lang={titleLang !== uiLang ? titleLang : undefined}>{sectionTitle}</h2>
          <h3 lang={headingLang !== uiLang ? headingLang : undefined}>{heading}</h3>
          {paragraphs.map((p: string, i: number) => {
            const pLang = langOf(`content.about.paragraphs.${i}`);
            return <p key={i} lang={pLang !== uiLang ? pLang : undefined}>{p}</p>;
          })}
          {statsEl}
          {button && (
            <a href={safeHref(button?.href) ?? '#'} className="btn btn-primary" lang={btnLang !== uiLang ? btnLang : undefined}>
              {button?.label || 'Mehr erfahren'}
            </a>
          )}
        </div>
      </section>
    );
  }

  if (variant === 'statistics') {
    return (
      <section id={anchor} className="about about--statistics">
        <div className="container">
          <h2 className="section-title" lang={titleLang !== uiLang ? titleLang : undefined}>{sectionTitle}</h2>
          <h3 lang={headingLang !== uiLang ? headingLang : undefined}>{heading}</h3>
          <div className="about-stats about-stats--large">
            {stats.map((stat: any, i: number) => {
              const labelLang = langOf(`content.about.stats.${i}.label`);
              return (
                <div key={i} className="stat-item">
                  <span className="stat-value">{stat.value}</span>
                  <span className="stat-label" lang={labelLang !== uiLang ? labelLang : undefined}>{stat.label}</span>
                </div>
              );
            })}
          </div>
          {paragraphs.map((p: string, i: number) => {
            const pLang = langOf(`content.about.paragraphs.${i}`);
            return <p key={i} lang={pLang !== uiLang ? pLang : undefined}>{p}</p>;
          })}
        </div>
      </section>
    );
  }

  // default: two-column, text left, image right
  return (
    <section id={anchor} className="about">
      <div className="container">
        <div className="about-content">
          <div className="about-text" data-aos="fade-right" data-aos-delay="100">
            <h2 className="section-title" lang={titleLang !== uiLang ? titleLang : undefined}>{sectionTitle}</h2>
            <h3 lang={headingLang !== uiLang ? headingLang : undefined}>{heading}</h3>
            {paragraphs.map((p: string, i: number) => {
              const pLang = langOf(`content.about.paragraphs.${i}`);
              return <p key={i} lang={pLang !== uiLang ? pLang : undefined}>{p}</p>;
            })}

            {statsEl}

            <a href={safeHref(button?.href) ?? '#'} className="btn btn-primary" lang={btnLang !== uiLang ? btnLang : undefined}>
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
            <div className="about-badge" lang={badgeLang !== uiLang ? badgeLang : undefined}>{badge}</div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default About;
