import React from 'react';

type Props = {
  loading: boolean;
  empty: boolean;
  loadingLabel?: string;
  emptyLabel?: string;
};

/**
 * Shared loading/empty state for content-driven sections (Blog, Portfolio, Services).
 * Errors are already surfaced globally by ContentContext's load-error banner.
 */
const SectionStatus: React.FC<Props> = ({
  loading,
  empty,
  loadingLabel = 'Wird geladen …',
  emptyLabel = 'Aktuell keine Einträge vorhanden.',
}) => {
  if (loading) {
    return (
      <p className="section-status section-status--loading" role="status">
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
