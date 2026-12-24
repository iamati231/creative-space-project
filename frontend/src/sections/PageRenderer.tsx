import React from 'react';
import { useSettings } from '../context/SettingsContext';
import { definitionOf } from './registry';
import { SectionRenderer, SectionRendererProps } from './SectionRenderer';
import SectionBoundary from './SectionBoundary';
import { EditModeContext } from './EditModeContext';
import type { PageModel } from './types';

export interface PageRendererProps {
  page: PageModel;
  /**
   * `live` is the site: it honours the feature flags of the Settings. `preview` is the editor's: it shows every visible
   * section whatever the site's flags say, and it writes nothing global (no storage, cookie, title or root attribute;
   * the providers that do are not mounted around it).
   */
  mode: 'live' | 'preview';
  /** The page is still loading: sections with a status line show it. */
  loading?: boolean;
  /** The editor's inline editing. It takes `mode="preview"` and `onSectionsChange`: without them it is ignored. */
  editable?: boolean;
  /** An edit in an editable preview; `path` leads into the `content` of that section. */
  onSectionsChange?: (sectionId: string, path: string, value: unknown) => void;
}

// In the editor, following a link would lose the unsaved edits, and submitting the contact form would send a real message.
function blockLink(event: React.MouseEvent) {
  if ((event.target as Element).closest('a')) event.preventDefault();
}

function blockSubmit(event: React.FormEvent) {
  event.preventDefault();
  event.stopPropagation();
}

/**
 * Draws the sections of a page one below the other, the way the site always has: the sections that are `visible`, in
 * order, each in a wrapper that alternates the background (`data-section-parity`); the hero keeps its own background, so it
 * has no wrapper and does not count. A section whose feature flag is off renders nothing but keeps its place in the
 * alternation, which the site has always done and the pixel check depends on.
 */
export function PageRenderer({ page, mode, loading = false, editable = false, onSectionsChange }: PageRendererProps) {
  const { getFeatureEnabled } = useSettings();
  const editing = mode === 'preview' && editable && onSectionsChange !== undefined;

  const sections = page.sections.filter((section) => {
    if (!section.visible) return false;
    if (definitionOf(section.type)) return true;
    // Stored data can name a type this build does not know; it is skipped, and it takes no place in the alternation.
    console.error(`PageRenderer: section "${section.id}" has the unknown type "${section.type}" and is skipped`);
    return false;
  });

  let place = 0;
  const parity = new Map<string, 'even' | 'odd'>();
  sections.forEach((section) => {
    if (section.type !== 'hero') parity.set(section.id, place++ % 2 === 0 ? 'even' : 'odd');
  });

  // What is drawn: on the site a section whose feature flag is off is not (it keeps its place in the alternation above, but it is not there
  // to link to: the arrow of a hero names the section after it).
  const drawn = sections.filter((section) => {
    const feature = definitionOf(section.type)!.feature;
    return !(mode === 'live' && feature && !getFeatureEnabled(feature, true));
  });

  const rendered = drawn.map((section, index) => {
    const props = {
      type: section.type,
      variant: section.variant,
      anchor: section.anchor,
      nextAnchor: drawn[index + 1]?.anchor,
      content: section.content,
      loading,
    } as SectionRendererProps;
    let element = (
      <SectionBoundary label={`section "${section.id}" (${section.type})`} resetKey={section.content}>
        <SectionRenderer {...props} />
      </SectionBoundary>
    );
    if (editing) {
      element = (
        <EditModeContext.Provider value={{ onChange: (path, value) => onSectionsChange!(section.id, path, value) }}>
          {element}
        </EditModeContext.Provider>
      );
    }
    const slot = parity.get(section.id);
    if (!slot) return <React.Fragment key={section.id}>{element}</React.Fragment>;
    return (
      <div key={section.id} data-section-parity={slot}>
        {element}
      </div>
    );
  });

  return mode === 'preview' ? (
    <div className="page-preview" onClickCapture={editing ? blockLink : undefined} onSubmitCapture={editing ? blockSubmit : undefined}>
      {rendered}
    </div>
  ) : (
    <>{rendered}</>
  );
}
