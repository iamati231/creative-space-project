import React from 'react';
import { SectionRenderer, SectionRendererProps } from '../../sections/SectionRenderer';
import SectionBoundary from '../../sections/SectionBoundary';
import { EditModeContext } from '../../sections/EditModeContext';
import type { SectionType } from '../../sections/schema';

const SCALE = 0.25;
// A file of the site: its Content-Security-Policy allows no `data:` address.
const PICTURE = '/placeholder.svg';

/** Gallery and portfolio start with empty lists, which would leave their tiles blank: a tile has pictures of its own, never saved. */
function withPictures(type: SectionType, variant: string, content: any) {
  if (type === 'gallery') return { ...content, images: [1, 2, 3].map(() => ({ src: PICTURE })) };
  // The portfolio's default layout moves on every 4 s once there is a second slide (WCAG 2.2.2).
  if (type === 'portfolio') return { ...content, slides: (variant === 'default' ? [1] : [1, 2, 3]).map(() => ({ bg: PICTURE })) };
  return content;
}

/**
 * A section as the library shows it (#47, spec §1.1): the real component, drawn small. It is a picture and not a second page:
 * nothing in it is read, reached or moving (PageEditor.css), and it is drawn as on the site, also beside an editable preview.
 */
export default function SectionThumbnail({ type, variant, content }: { type: SectionType; variant: string; content: unknown }) {
  const props = { type, variant, content: withPictures(type, variant, content), anchor: '' } as SectionRendererProps;
  return (
    <div
      className="pe-thumbnail"
      aria-hidden="true"
      // React 18 drops a boolean `inert`, and its types know none: as a string it reaches the element.
      {...{ inert: '' }}
      style={{ width: 240, height: 180, overflow: 'hidden', pointerEvents: 'none' }}
    >
      <div
        className="page-preview"
        style={{ width: `${100 / SCALE}%`, minHeight: `${100 / SCALE}%`, transform: `scale(${SCALE})`, transformOrigin: 'top left' }}
      >
        <EditModeContext.Provider value={null}>
          <SectionBoundary label={`thumbnail "${type}" (${variant})`} resetKey={content}>
            <SectionRenderer {...props} />
          </SectionBoundary>
        </EditModeContext.Provider>
      </div>
    </div>
  );
}
