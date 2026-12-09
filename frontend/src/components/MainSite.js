import React from 'react';
import { useContent } from '../context/ContentContext';
import { useSettings } from '../context/SettingsContext';
import Header from './Header';
import Footer from './Footer';
import { SectionRenderer } from '../sections/SectionRenderer';

const DEFAULT_BLOCK_ORDER = [
  { id: 'hero', enabled: true },
  { id: 'about', enabled: true },
  { id: 'services', enabled: true },
  { id: 'portfolio', enabled: true },
  { id: 'blog', enabled: true },
  { id: 'contact', enabled: true },
];

function MainSite() {
  const { getFeatureEnabled } = useSettings();
  const content = useContent();
  const portfolioFeatureOn = getFeatureEnabled('feature.portfolio.enabled', true);
  const blogFeatureOn = getFeatureEnabled('feature.blog.enabled', true);

  const blockOrder = Array.isArray(content.blockOrder) && content.blockOrder.length > 0
    ? content.blockOrder
    : DEFAULT_BLOCK_ORDER;

  const loading = Boolean(content.isLoading);
  const sectionMap = {
    hero: <SectionRenderer type="hero" variant="default" anchor="hero" content={content.hero} />,
    about: <SectionRenderer type="about" variant="default" anchor="about" content={content.about} />,
    services: <SectionRenderer type="services" variant="default" anchor="services" content={content.services} loading={loading} />,
    portfolio: portfolioFeatureOn
      ? <SectionRenderer type="portfolio" variant="default" anchor="portfolio" content={content.portfolio} loading={loading} />
      : null,
    blog: blogFeatureOn ? <SectionRenderer type="blog" variant="default" anchor="blog" content={content.blog} /> : null,
    contact: <SectionRenderer type="contact" variant="default" anchor="contact" content={content.contact} />,
  };

  const customSections = Array.isArray(content.customSections) ? content.customSections : [];
  const customSectionMap = customSections.reduce((acc, section) => {
    if (!section?.id) return acc;
    acc[section.id] = (
      <SectionRenderer type="custom" variant={section.template === 'cards' ? 'cards' : 'text'} anchor={section.id} content={section} />
    );
    return acc;
  }, {});

  // Pre-compute parity for each enabled block (Hero is excluded from alternation count
  // because it has its own full-bleed background)
  const parityMap = {};
  let sectionCount = 0;
  blockOrder.filter(b => b.enabled).forEach(b => {
    if (b.id === 'hero') return; // Hero keeps its own background
    parityMap[b.id] = sectionCount % 2 === 0 ? 'even' : 'odd';
    sectionCount++;
  });

  return (
    <>
      <Header />
      {blockOrder
        .filter(b => b.enabled)
        .map((b) => {
          const builtIn = sectionMap[b.id];
          const custom = customSectionMap[b.id];
          if (builtIn === null) return null;
          const rendered = builtIn || custom;
          if (!rendered) return null;

          const parity = parityMap[b.id];
          // Hero: no wrapper, keep its own background
          if (!parity) return <React.Fragment key={b.id}>{rendered}</React.Fragment>;

          return (
            <div key={b.id} data-section-parity={parity}>
              {rendered}
            </div>
          );
        })}
      <Footer />
    </>
  );
}

export default MainSite;
