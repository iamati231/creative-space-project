/**
 * Shared ordering for content keys across admin editors (Header -> Footer).
 * Kept in one place to avoid duplicated sorting logic in multiple components.
 */
export const CONTENT_SECTION_ORDER = ['header', 'hero', 'about', 'services', 'portfolio', 'blog', 'contact', 'footer'];

export const getContentSection = (key = '') => key.split('.')[1] || 'misc';

export const byContentFlowOrder = (leftKey, rightKey) => {
  const sectionA = getContentSection(leftKey);
  const sectionB = getContentSection(rightKey);
  const indexA = CONTENT_SECTION_ORDER.indexOf(sectionA);
  const indexB = CONTENT_SECTION_ORDER.indexOf(sectionB);
  const orderA = indexA === -1 ? Number.MAX_SAFE_INTEGER : indexA;
  const orderB = indexB === -1 ? Number.MAX_SAFE_INTEGER : indexB;

  if (orderA !== orderB) return orderA - orderB;
  return String(leftKey).localeCompare(String(rightKey), 'de');
};
