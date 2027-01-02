import React from 'react';
import { useTranslation } from 'react-i18next';
import ResponsiveImage from './ResponsiveImage';
import { safeHref } from '../utils/safeUrl';
import { useContent } from '../context/ContentContext';
import { Editable } from '../sections/Editable';
import { useEditableList } from '../sections/useEditableList';
import { LinkTarget } from '../sections/LinkTarget';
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

  const paragraphList = useEditableList('paragraphs', paragraphs, () => '', 'Absatz');
  const statList = useEditableList('stats', stats, () => ({ value: '', label: '' }), 'Kennzahl');

  const headings = (
    <>
      <h2 className="section-title" lang={titleLang !== uiLang ? titleLang : undefined}><Editable path="sectionTitle" placeholder="Abschnittstitel">{sectionTitle}</Editable></h2>
      <h3 lang={headingLang !== uiLang ? headingLang : undefined}><Editable path="heading" placeholder="Überschrift">{heading}</Editable></h3>
    </>
  );
  const paragraphsEl = (
    <>
      {paragraphs.map((p: string, i: number) => {
        const pLang = langOf(`content.about.paragraphs.${i}`);
        return (
          <p key={i} lang={pLang !== uiLang ? pLang : undefined}>
            <Editable path={`paragraphs.${i}`} placeholder="Absatz">{p}</Editable>
            {paragraphList.controls(i)}
          </p>
        );
      })}
      {paragraphList.add}
    </>
  );
  const statItems = stats.map((stat: any, i: number) => {
    const labelLang = langOf(`content.about.stats.${i}.label`);
    return (
      <div key={i} className="stat-item">
        <span className="stat-value"><Editable path={`stats.${i}.value`} placeholder="Kennzahl">{stat.value}</Editable></span>
        <span className="stat-label" lang={labelLang !== uiLang ? labelLang : undefined}><Editable path={`stats.${i}.label`} placeholder="Bezeichnung">{stat.label}</Editable></span>
        {statList.controls(i)}
      </div>
    );
  });
  const statsEl = (
    <>
      {stats.length > 0 && <div className="about-stats">{statItems}</div>}
      {statList.add}
    </>
  );
  const link = (
    <>
      <a href={safeHref(button?.href) ?? '#'} className="btn btn-primary" lang={btnLang !== uiLang ? btnLang : undefined}>
        <Editable path="button.label" placeholder="Button">{button?.label || 'Mehr erfahren'}</Editable>
      </a>
      <LinkTarget path="button.href" value={button?.href} name="Button" whenEmpty="Ohne Ziel führt der Button an den Seitenanfang." />
    </>
  );

  if (variant === 'editorial') {
    return (
      <section id={anchor} className="about about--editorial">
        <div className="container">
          {headings}
          {paragraphsEl}
          {statsEl}
          {button && link}
        </div>
      </section>
    );
  }

  if (variant === 'statistics') {
    return (
      <section id={anchor} className="about about--statistics">
        <div className="container">
          {headings}
          <div className="about-stats about-stats--large">{statItems}</div>
          {statList.add}
          {paragraphsEl}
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
            {headings}
            {paragraphsEl}

            {statsEl}

            {link}
          </div>

          <div className="about-image" data-aos="fade-left" data-aos-delay="200">
            <ResponsiveImage
              src={image?.src}
              alt={image?.alt || heading || ''}
              aspectRatio="3 / 2"
              className="about-image-main"
            />
            <div className="about-badge" lang={badgeLang !== uiLang ? badgeLang : undefined}><Editable path="badge" placeholder="Badge">{badge}</Editable></div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default About;
