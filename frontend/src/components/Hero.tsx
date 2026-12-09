import React from 'react';
import { FaChevronDown } from 'react-icons/fa';
import { useContent } from '../context/ContentContext';
import { prefersReducedMotion } from '../utils/aosConfig';
import { safeHref } from '../utils/safeUrl';

const Hero: React.FC = () => {
  const content = useContent() as any;
  const { title, subtitle, buttons } = content.hero || {};

  const handleScrollDown = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    document.querySelector('#about')?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  return (
    <section id="hero" className="hero">
      <div className="container">
        <div className="hero-content" data-aos="fade-up">
          <h1 className="hero-title">{title}</h1>
          <p className="hero-subtitle">{subtitle}</p>
          <div className="hero-buttons">
            <a href={safeHref(buttons?.primary?.href)} className="btn btn-primary">
              <i className="fas fa-paper-plane"></i>
              {buttons?.primary?.label}
            </a>
            <a href={safeHref(buttons?.secondary?.href)} className="btn btn-secondary">
              <i className="fas fa-eye"></i>
              {buttons?.secondary?.label}
            </a>
          </div>
        </div>
      </div>
      <a href="#about" className="scroll-down" onClick={handleScrollDown}>
        <FaChevronDown />
      </a>
    </section>
  );
};

export default Hero;
