import React from 'react';
import { useTranslation } from 'react-i18next';
import { FaChevronDown } from 'react-icons/fa';
import { safeHref, safeMediaSrc } from '../utils/safeUrl';
import ResponsiveImage from './ResponsiveImage';
import HeroActions from './HeroActions';
import { useContent } from '../context/ContentContext';
import { Editable } from '../sections/Editable';
import type { SectionProps } from '../sections/types';

/**
 * The hero in four layouts. All of them are the dark band the transparent header above it is made for (white text, the theme
 * shows in the buttons and in a tint of the band); they differ in how the content and the picture are laid out:
 *   default    the centered text, as it always was. It draws no picture.
 *   split      the text on one side of the picture, 50/50. A picture on the left comes first in the DOM, too.
 *   editorial  the picture fills the screen behind the text, under a scrim that keeps the text readable on any picture.
 *   bento      the heading over the full width, below it the text and the picture as two tiles of an asymmetric grid.
 * The reading order is the DOM order in every layout: nothing is moved by CSS. The picture is the element the visitor waits
 * for, so it is eager and has a high fetch priority.
 */
const Hero: React.FC<SectionProps<'hero'>> = ({ content, variant, anchor = 'hero', nextAnchor }) => {
  const { title, subtitle, buttons, image, imagePosition } = content;
  const { t, i18n } = useTranslation('ui');
  const { langOf = () => 'de' } = useContent() as any;
  const uiLang = (i18n.resolvedLanguage || i18n.language || 'de').split('-')[0];

  // Provenance of each visible text. 'de' = German fallback, uiLang = was actually translated.
  const titleLang = langOf('content.hero.title');
  const subtitleLang = langOf('content.hero.subtitle');
  const btnLang = langOf('content.hero.buttons.primary.label');
  const scrollLang = uiLang; // scroll arrow label is from the UI bundle

  // If any text has a different language from the page root, every text needs an explicit mark.
  const isMixed = [titleLang, subtitleLang, btnLang, scrollLang].some((l) => l !== uiLang);

  const heading = <h1 className="hero-title" lang={isMixed ? titleLang : undefined}><Editable path="title" placeholder="Titel">{title}</Editable></h1>;
  const lead = <p className="hero-subtitle" lang={isMixed ? subtitleLang : undefined}><Editable path="subtitle" placeholder="Untertitel">{subtitle}</Editable></p>;
  const actions = (
    <div lang={isMixed ? btnLang : undefined}>
      <HeroActions primary={buttons?.primary} secondary={buttons?.secondary} />
    </div>
  );
  // The arrow is an icon: the label is its name, in the language of the page (the labels that ship with the app, i18nUi.ts). It is a link
  // like any other, to the section below the hero (the page says which that is; the site's own page always had About there), and nothing
  // more: the browser follows it, with the scroll behaviour of the stylesheet (smooth, none for reduced motion), moves the address and the
  // reading position of a screen reader, and the section is the `:target`.
  const scrollDown = (
    <a href={safeHref(`#${nextAnchor || 'about'}`)} className="scroll-down" aria-label={t('hero.scrollDown')} lang={isMixed ? scrollLang : undefined}>
      <FaChevronDown aria-hidden="true" focusable="false" />
    </a>
  );

  // A picture that cannot be drawn (none, or a source that is not allowed) is no picture: the layout is its text alone.
  const src = safeMediaSrc(image?.src);
  const picture = (className: string, aspectRatio: string) =>
    src ? <ResponsiveImage src={src} alt={image?.alt || title || ''} priority aspectRatio={aspectRatio} className={className} /> : null;

  if (variant === 'split') {
    const text = <div className="hero-content hero-split__text">{heading}{lead}{actions}</div>;
    const side = picture('hero-split__image', '4 / 3');
    return (
      <section id={anchor} className="hero hero-split">
        <div className="container">
          <div className="hero-split__layout">
            {imagePosition === 'left' ? <>{side}{text}</> : <>{text}{side}</>}
          </div>
        </div>
      </section>
    );
  }

  if (variant === 'editorial') {
    return (
      <section id={anchor} className={src ? 'hero hero-editorial' : 'hero hero-editorial hero-editorial--plain'}>
        <div className="container">
          <div className="hero-content">{heading}{lead}{actions}</div>
        </div>
        {picture('hero-editorial__image', '16 / 9')}
        {scrollDown}
      </section>
    );
  }

  if (variant === 'bento') {
    const media = picture('hero-bento__image', '4 / 3');
    return (
      <section id={anchor} className="hero hero-bento">
        <div className="container">
          {heading}
          <div className="hero-bento__grid">
            <div className="hero-bento__tile">{lead}{actions}</div>
            {media && <div className="hero-bento__tile hero-bento__tile--media">{media}</div>}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section id={anchor} className="hero">
      <div className="container">
        <div className="hero-content" data-aos="fade-up">
          {heading}
          {lead}
          {actions}
        </div>
      </div>
      {scrollDown}
    </section>
  );
};

export default Hero;
