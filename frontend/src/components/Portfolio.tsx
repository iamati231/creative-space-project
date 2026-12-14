import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import SectionStatus from './SectionStatus';
import { safeCssUrl } from '../utils/safeUrl';
import { useContent } from '../context/ContentContext';
import type { SectionProps } from '../sections/types';

const Portfolio: React.FC<SectionProps<'portfolio'>> = ({ content, loading: isLoading, anchor = 'portfolio' }) => {
  const { sectionTitle, slides = [] } = content;
  const { langOf = () => 'de' } = useContent() as any;
  const { i18n } = useTranslation('ui');
  const uiLang = (i18n.resolvedLanguage || i18n.language || 'de').split('-')[0];
  const [currentSlide, setCurrentSlide] = useState(0);
  const [isAutoPlay, setIsAutoPlay] = useState(true);

  useEffect(() => {
    if (!isAutoPlay || slides.length === 0) return;
    const interval = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % slides.length);
    }, 4000);
    return () => clearInterval(interval);
  }, [isAutoPlay, slides.length]);

  const nextSlide = () => setCurrentSlide((prev) => (prev + 1) % slides.length);
  const prevSlide = () => setCurrentSlide((prev) => (prev - 1 + slides.length) % slides.length);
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
        <div
          className="slider-wrapper"
          onMouseEnter={() => setIsAutoPlay(false)}
          onMouseLeave={() => setIsAutoPlay(true)}
        >
          <div className="slider">
            {slides.map((slide: any, index: number) => {
              const slideLang = langOf(`content.portfolio.slides.${index}.title`);
              return (
              <div
                key={index}
                role="img"
                aria-label={slide.title || slide.subtitle || `Portfolio item ${index + 1}`}
                lang={slideLang !== uiLang ? slideLang : undefined}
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
            <button className="slider-btn" onClick={prevSlide}>
              <i className="fas fa-chevron-left"></i>
            </button>
            <div className="slider-dots">
              {slides.map((_: unknown, index: number) => (
                <button
                  key={index}
                  className={`slider-dot ${index === currentSlide ? 'active' : ''}`}
                  onClick={() => setCurrentSlide(index)}
                />
              ))}
            </div>
            <button className="slider-btn" onClick={nextSlide}>
              <i className="fas fa-chevron-right"></i>
            </button>
          </div>
        </div>
        )}
      </div>
    </section>
  );
};

export default Portfolio;
