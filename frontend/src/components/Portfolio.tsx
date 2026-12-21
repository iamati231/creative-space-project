import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import SectionStatus from './SectionStatus';
import { safeCssUrl, safeMediaSrc } from '../utils/safeUrl';
import { useContent } from '../context/ContentContext';
import type { SectionProps } from '../sections/types';

type Slide = { title?: string; subtitle?: string; bg?: string; tag?: string; [k: string]: unknown };

function altFor(slide: Slide, i: number) {
  return slide.title || slide.subtitle || `Portfolio item ${i + 1}`;
}

function SlideOverlay({ slide }: { slide: Slide }) {
  return (
    <div className="portfolio-card__overlay">
      {slide.tag && <span className="slide-tag">{slide.tag}</span>}
      {slide.title && <p className="portfolio-card__title">{slide.title}</p>}
      {slide.subtitle && <p className="portfolio-card__sub">{slide.subtitle}</p>}
    </div>
  );
}

function SlideImg({ slide, i, className }: { slide: Slide; i: number; className: string }) {
  return <img src={safeMediaSrc(slide.bg) || ''} alt={altFor(slide, i)} className={className} loading="lazy" />;
}

function GridVariant({ slides, langOf, uiLang }: { slides: Slide[]; langOf: (k: string) => string; uiLang: string }) {
  return (
    <ul className="portfolio-grid" role="list">
      {slides.map((slide, i) => {
        const lang = langOf(`content.portfolio.slides.${i}.title`);
        return (
          <li key={i} className="portfolio-grid__item portfolio-card" lang={lang !== uiLang ? lang : undefined}>
            <SlideImg slide={slide} i={i} className="portfolio-card__img" />
            <SlideOverlay slide={slide} />
          </li>
        );
      })}
    </ul>
  );
}

function MasonryVariant({ slides, langOf, uiLang }: { slides: Slide[]; langOf: (k: string) => string; uiLang: string }) {
  return (
    <ul className="portfolio-masonry" role="list">
      {slides.map((slide, i) => {
        const lang = langOf(`content.portfolio.slides.${i}.title`);
        return (
          <li key={i} className="portfolio-masonry__item portfolio-card" lang={lang !== uiLang ? lang : undefined}>
            <SlideImg slide={slide} i={i} className="portfolio-card__img" />
            <SlideOverlay slide={slide} />
          </li>
        );
      })}
    </ul>
  );
}

function FeaturedVariant({ slides, langOf, uiLang }: { slides: Slide[]; langOf: (k: string) => string; uiLang: string }) {
  const [featured, ...rest] = slides;
  const featLang = langOf('content.portfolio.slides.0.title');
  return (
    <div className="portfolio-featured">
      {featured && (
        // featured project first in DOM — no CSS reorder
        <div className="portfolio-featured__main portfolio-card" lang={featLang !== uiLang ? featLang : undefined}>
          <SlideImg slide={featured} i={0} className="portfolio-card__img" />
          <div className="portfolio-card__overlay portfolio-card__overlay--always">
            {featured.tag && <span className="slide-tag">{featured.tag}</span>}
            {featured.title && <p className="portfolio-card__title">{featured.title}</p>}
            {featured.subtitle && <p className="portfolio-card__sub">{featured.subtitle}</p>}
          </div>
        </div>
      )}
      {rest.length > 0 && (
        <ul className="portfolio-featured__grid" role="list">
          {rest.map((slide, i) => {
            const lang = langOf(`content.portfolio.slides.${i + 1}.title`);
            return (
              <li key={i} className="portfolio-card" lang={lang !== uiLang ? lang : undefined}>
                <SlideImg slide={slide} i={i + 1} className="portfolio-card__img" />
                <SlideOverlay slide={slide} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function SliderVariant({ slides, langOf, uiLang }: { slides: Slide[]; langOf: (k: string) => string; uiLang: string }) {
  const { t } = useTranslation('ui');
  // shortcut: matchMedia may be absent in test jsdom; falls back to false
  const prefersReduced = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [currentSlide, setCurrentSlide] = useState(0);
  const [isAutoPlay, setIsAutoPlay] = useState(!prefersReduced);

  useEffect(() => {
    if (!isAutoPlay || slides.length === 0) return;
    const id = setInterval(() => setCurrentSlide((p) => (p + 1) % slides.length), 4000);
    return () => clearInterval(id);
  }, [isAutoPlay, slides.length]);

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
    >
      <div className="slider">
        {slides.map((slide, index) => {
          const lang = langOf(`content.portfolio.slides.${index}.title`);
          return (
            <div
              key={index}
              role="img"
              aria-label={altFor(slide, index)}
              lang={lang !== uiLang ? lang : undefined}
              className={`slide ${index === currentSlide ? 'active' : ''}`}
              style={index === currentSlide ? { backgroundImage: safeCssUrl(slide.bg) } : undefined}
            >
              <div className="slide-content">
                <span className="slide-tag">{slide.tag}</span>
                <h3 className="slide-title">{slide.title}</h3>
                <p className="slide-subtitle">{slide.subtitle}</p>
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
  const { langOf = () => 'de' } = useContent() as any;
  const { i18n } = useTranslation('ui');
  const uiLang = (i18n.resolvedLanguage || i18n.language || 'de').split('-')[0];
  const titleLang = langOf('content.portfolio.sectionTitle');

  return (
    <section id={anchor} className="portfolio">
      <div className="container">
        <h2 className="section-title" lang={titleLang !== uiLang ? titleLang : undefined} data-aos="fade-right">{sectionTitle}</h2>

        <SectionStatus
          loading={Boolean(isLoading)}
          empty={!isLoading && slides.length === 0}
          emptyLabel="Noch keine Portfolio-Projekte hinterlegt."
        />

        {!isLoading && slides.length > 0 && (
          <>
            {variant === 'grid'     && <GridVariant slides={slides} langOf={langOf} uiLang={uiLang} />}
            {variant === 'masonry'  && <MasonryVariant slides={slides} langOf={langOf} uiLang={uiLang} />}
            {variant === 'featured' && <FeaturedVariant slides={slides} langOf={langOf} uiLang={uiLang} />}
            {(variant === 'default' || !['grid', 'masonry', 'featured'].includes(variant as string)) &&
              <SliderVariant slides={slides} langOf={langOf} uiLang={uiLang} />}
          </>
        )}
      </div>
    </section>
  );
};

export default Portfolio;
