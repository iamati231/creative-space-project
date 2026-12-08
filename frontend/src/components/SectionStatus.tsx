import React from 'react';

type Props = {
  loading: boolean;
  empty: boolean;
  loadingLabel?: string;
  emptyLabel?: string;
};

/**
 * Shared loading/empty state for content-driven sections (Blog, Portfolio, Services).
 * Errors are already surfaced globally by ContentContext's load-error banner, and the
 * loading announcement is a single shared live region there too (ContentContext renders
 * one for the whole page) - this component has no role="status" of its own, so mounting
 * it in several sections at once doesn't trigger duplicate screen-reader announcements.
 */
const SectionStatus: React.FC<Props> = ({
  loading,
  empty,
  loadingLabel = 'Wird geladen …',
  emptyLabel = 'Aktuell keine Einträge vorhanden.',
}) => {
  if (loading) {
    return (
      <p className="section-status section-status--loading">
        {loadingLabel}
      </p>
    );
  }
  if (empty) {
    return <p className="section-status section-status--empty">{emptyLabel}</p>;
  }
  return null;
};

export default SectionStatus;
