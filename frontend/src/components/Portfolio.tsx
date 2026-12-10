import React, { useState, useEffect } from 'react';
import { useContent } from '../context/ContentContext';
import SectionStatus from './SectionStatus';
import { safeCssUrl } from '../utils/safeUrl';

const Portfolio: React.FC = () => {
  const content = useContent() as any;
  const { sectionTitle, slides = [] } = content.portfolio || {};
  const { isLoading } = content;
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

  return (
    <section id="portfolio" className="portfolio">
      <div className="container">
        <h2 className="section-title" data-aos="fade-right">{sectionTitle}</h2>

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
            {slides.map((slide: any, index: number) => (
              <div
                key={index}
                role="img"
                aria-label={slide.title || slide.subtitle || `Portfolio item ${index + 1}`}
                className={`slide ${index === currentSlide ? 'active' : ''}`}
                style={index === currentSlide ? { backgroundImage: safeCssUrl(slide.bg) } : undefined}
              >
                <div className="slide-content">
                  <span className="slide-tag">{slide.tag}</span>
                  <h3 className="slide-title">{slide.title}</h3>
                  <p className="slide-subtitle">{slide.subtitle}</p>
                </div>
              </div>
            ))}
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
