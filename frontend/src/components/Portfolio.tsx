import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import SectionStatus from './SectionStatus';
import { safeCssUrl, safeMediaSrc } from '../utils/safeUrl';
import { useContent } from '../context/ContentContext';
import { Editable } from '../sections/Editable';
import { useEditing } from '../sections/EditModeContext';
import { useEditableList } from '../sections/useEditableList';
import type { SectionProps } from '../sections/types';

type Slide = { title?: string; subtitle?: string; bg?: string; tag?: string; [k: string]: unknown };
type List = ReturnType<typeof useEditableList>;
type VariantProps = { slides: Slide[]; list: List; langOf: (k: string) => string; uiLang: string };

function altFor(slide: Slide, i: number) {
  return slide.title || slide.subtitle || `Portfolio item ${i + 1}`;
}

/** The texts of a card. The editor's controls are in here too: the card clips what stands beside its overlay. */
function SlideOverlay({ slide, i, list, always }: { slide: Slide; i: number; list: List; always?: boolean }) {
  const editing = useEditing();
  return (
    // Without `--always` the overlay shows on hover only, which would hide the fields.
    <div className={always || editing ? 'portfolio-card__overlay portfolio-card__overlay--always' : 'portfolio-card__overlay'}>
      {(slide.tag || editing) && <span className="slide-tag"><Editable path={`slides.${i}.tag`} placeholder="Schlagwort">{slide.tag}</Editable></span>}
      {(slide.title || editing) && <p className="portfolio-card__title"><Editable path={`slides.${i}.title`} placeholder="Projekttitel">{slide.title}</Editable></p>}
      {(slide.subtitle || editing) && <p className="portfolio-card__sub"><Editable path={`slides.${i}.subtitle`} placeholder="Projektuntertitel">{slide.subtitle}</Editable></p>}
      {list.controls(i)}
    </div>
  );
}

function SlideImg({ slide, i, className }: { slide: Slide; i: number; className: string }) {
  return <img src={safeMediaSrc(slide.bg) || ''} alt={altFor(slide, i)} className={className} loading="lazy" />;
}

function GridVariant({ slides, list, langOf, uiLang }: VariantProps) {
  return (
    <ul className="portfolio-grid" role="list">
      {slides.map((slide, i) => {
        const lang = langOf(`content.portfolio.slides.${i}.title`);
        return (
          <li key={i} className="portfolio-grid__item portfolio-card" lang={lang !== uiLang ? lang : undefined}>
            <SlideImg slide={slide} i={i} className="portfolio-card__img" />
            <SlideOverlay slide={slide} i={i} list={list} />
          </li>
        );
      })}
    </ul>
  );
}

function MasonryVariant({ slides, list, langOf, uiLang }: VariantProps) {
  return (
    <ul className="portfolio-masonry" role="list">
      {slides.map((slide, i) => {
        const lang = langOf(`content.portfolio.slides.${i}.title`);
        return (
          <li key={i} className="portfolio-masonry__item portfolio-card" lang={lang !== uiLang ? lang : undefined}>
            <SlideImg slide={slide} i={i} className="portfolio-card__img" />
            <SlideOverlay slide={slide} i={i} list={list} />
          </li>
        );
      })}
    </ul>
  );
}

function FeaturedVariant({ slides, list, langOf, uiLang }: VariantProps) {
  const [featured, ...rest] = slides;
  const featLang = langOf('content.portfolio.slides.0.title');
  return (
    <div className="portfolio-featured">
      {featured && (
        // featured project first in DOM — no CSS reorder
        <div className="portfolio-featured__main portfolio-card" lang={featLang !== uiLang ? featLang : undefined}>
          <SlideImg slide={featured} i={0} className="portfolio-card__img" />
          <SlideOverlay slide={featured} i={0} list={list} always />
        </div>
      )}
      {rest.length > 0 && (
        <ul className="portfolio-featured__grid" role="list">
          {rest.map((slide, i) => {
            const lang = langOf(`content.portfolio.slides.${i + 1}.title`);
            return (
              <li key={i} className="portfolio-card" lang={lang !== uiLang ? lang : undefined}>
                <SlideImg slide={slide} i={i + 1} className="portfolio-card__img" />
                <SlideOverlay slide={slide} i={i + 1} list={list} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function SliderVariant({ slides, list, langOf, uiLang }: VariantProps) {
  const { t } = useTranslation('ui');
  const editing = useEditing();
  // The slider's own labels are in the UI language. They are marked where what surrounds the section is not (a CMS page).
  const { rootLang = uiLang } = useContent() as any;
  // shortcut: matchMedia may be absent in test jsdom; falls back to false
  const prefersReduced = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [currentSlide, setCurrentSlide] = useState(0);
  const [isAutoPlay, setIsAutoPlay] = useState(!prefersReduced);
  // The editor can remove the slide that is shown: without this, removing the last one would leave none.
  if (currentSlide >= slides.length) setCurrentSlide(slides.length - 1);

  useEffect(() => {
    if (editing || !isAutoPlay || slides.length === 0) return;
    const id = setInterval(() => setCurrentSlide((p) => (p + 1) % slides.length), 4000);
    return () => clearInterval(id);
  }, [editing, isAutoPlay, slides.length]);

  const nextSlide = useCallback(() => setCurrentSlide((p) => (p + 1) % slides.length), [slides.length]);
  const prevSlide = useCallback(() => setCurrentSlide((p) => (p - 1 + slides.length) % slides.length), [slides.length]);

  const handleKey = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') nextSlide();
    else if (e.key === 'ArrowLeft') prevSlide();
  }, [nextSlide, prevSlide]);

  return (
    <div
      className="slider-wrapper"
      onMouseEnter={() => setIsAutoPlay(false)}
      onMouseLeave={() => { if (!prefersReduced) setIsAutoPlay(true); }}
      onKeyDown={handleKey}
      role="region"
      aria-roledescription="carousel"
      aria-label={t('portfolio.carousel')}
      lang={rootLang !== uiLang ? uiLang : undefined}
    >
      <div className="slider">
        {slides.map((slide, index) => {
          const lang = langOf(`content.portfolio.slides.${index}.title`);
          return (
            <div
              key={index}
              // An image hides what it contains from assistive technology: in the editor that would be the fields.
              role={editing ? undefined : 'img'}
              aria-label={editing ? undefined : altFor(slide, index)}
              lang={lang !== uiLang ? lang : undefined}
              className={`slide ${index === currentSlide ? 'active' : ''}`}
              style={index === currentSlide ? { backgroundImage: safeCssUrl(slide.bg) } : undefined}
            >
              <div className="slide-content">
                <span className="slide-tag"><Editable path={`slides.${index}.tag`} placeholder="Schlagwort">{slide.tag}</Editable></span>
                <h3 className="slide-title"><Editable path={`slides.${index}.title`} placeholder="Projekttitel">{slide.title}</Editable></h3>
                <p className="slide-subtitle"><Editable path={`slides.${index}.subtitle`} placeholder="Projektuntertitel">{slide.subtitle}</Editable></p>
                {/* Only the shown slide is drawn: a moved one is shown, or its button could not be focused. */}
                {list.controls(index, setCurrentSlide)}
              </div>
            </div>
          );
        })}
      </div>

      <div className="slider-progress">
        <div
          className="slider-progress-bar"
          style={{ width: `${((currentSlide + 1) / Math.max(slides.length, 1)) * 100}%` }}
        />
      </div>

      <div className="slider-controls">
        <button className="slider-btn" onClick={prevSlide} aria-label={t('portfolio.prev')}>
          <i className="fas fa-chevron-left" aria-hidden="true"></i>
        </button>
        <div className="slider-dots" role="tablist" aria-label={t('portfolio.dots')}>
          {slides.map((slide, index) => (
            <button
              key={index}
              role="tab"
              aria-selected={index === currentSlide}
              aria-label={altFor(slide, index)}
              // The name of the slide, so in its language, inside a slider that may be marked with another one.
              lang={rootLang !== uiLang ? langOf(`content.portfolio.slides.${index}.title`) : undefined}
              className={`slider-dot ${index === currentSlide ? 'active' : ''}`}
              onClick={() => setCurrentSlide(index)}
            />
          ))}
        </div>
        <button className="slider-btn" onClick={nextSlide} aria-label={t('portfolio.next')}>
          <i className="fas fa-chevron-right" aria-hidden="true"></i>
        </button>
      </div>
    </div>
  );
}

const Portfolio: React.FC<SectionProps<'portfolio'>> = ({ content, variant = 'default', loading: isLoading, anchor = 'portfolio' }) => {
  const { sectionTitle, slides = [] } = content;
  // No `newItem`: a new slide would have no picture (`bg`), which has no editor.
  const list = useEditableList('slides', slides);
  const { langOf = () => 'de' } = useContent() as any;
  const { i18n } = useTranslation('ui');
  const uiLang = (i18n.resolvedLanguage || i18n.language || 'de').split('-')[0];
  const titleLang = langOf('content.portfolio.sectionTitle');

  return (
    <section id={anchor} className="portfolio">
      <div className="container">
        <h2 className="section-title" lang={titleLang !== uiLang ? titleLang : undefined} data-aos="fade-right"><Editable path="sectionTitle" placeholder="Abschnittstitel">{sectionTitle}</Editable></h2>

        <SectionStatus
          loading={Boolean(isLoading)}
          empty={!isLoading && slides.length === 0}
          emptyLabel="Noch keine Portfolio-Projekte hinterlegt."
        />

        {!isLoading && slides.length > 0 && (
          <>
            {variant === 'grid'     && <GridVariant slides={slides} list={list} langOf={langOf} uiLang={uiLang} />}
            {variant === 'masonry'  && <MasonryVariant slides={slides} list={list} langOf={langOf} uiLang={uiLang} />}
            {variant === 'featured' && <FeaturedVariant slides={slides} list={list} langOf={langOf} uiLang={uiLang} />}
            {(variant === 'default' || !['grid', 'masonry', 'featured'].includes(variant as string)) &&
              <SliderVariant slides={slides} list={list} langOf={langOf} uiLang={uiLang} />}
          </>
        )}
      </div>
    </section>
  );
};

export default Portfolio;
