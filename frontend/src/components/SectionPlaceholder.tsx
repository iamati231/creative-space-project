import React from 'react';

/** Placeholder rendered for stub section types until their real UI lands in a later issue. */
const SectionPlaceholder: React.FC<{ content?: { sectionTitle?: string }; anchor?: string }> = ({ content, anchor }) => (
  <section id={anchor} data-section-placeholder="true">
    {content?.sectionTitle && (
      <div className="container">
        <h2 className="section-title">{content.sectionTitle}</h2>
      </div>
    )}
  </section>
);

export default SectionPlaceholder;
