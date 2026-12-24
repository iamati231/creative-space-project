import React from 'react';
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import type { DragEndEvent } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { useSettings } from '../context/SettingsContext';
import { definitionOf } from './registry';
import { isDrawn } from './drawn';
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
  /** A section was moved by its handle to the place of another. Without it an editable preview has no handles. */
  onReorder?: (activeId: string, overId: string) => void;
}

// dnd-kit's own instructions are English.
const SORT_INSTRUCTIONS = {
  draggable: 'Zum Verschieben die Leertaste drücken, mit den Pfeiltasten bewegen, mit der Leertaste ablegen, mit Escape abbrechen.',
};

/** A section of the sortable preview. `place` counts the drawn sections from 1 and names the handle. */
function SortableSection({ id, place, children }: { id: string; place: number; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      className={isDragging ? 'pe-section pe-section--dragging' : 'pe-section'}
      // Moved and never scaled, as the sections differ in height.
      style={{ transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined, transition }}
    >
      <div className="pe-section-chrome">
        <button
          type="button"
          className="pe-drag-handle"
          aria-label={`Section ${place} verschieben`}
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
        >
          <i className="fas fa-grip-vertical" aria-hidden="true" />
        </button>
      </div>
      {children}
    </div>
  );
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
export function PageRenderer({ page, mode, loading = false, editable = false, onSectionsChange, onReorder }: PageRendererProps) {
  const { getFeatureEnabled } = useSettings();
  const editing = mode === 'preview' && editable && onSectionsChange !== undefined;
  const sortable = editing && onReorder !== undefined;
  const sensors = useSensors(useSensor(PointerSensor), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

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
  const drawn = sections.filter((section) => isDrawn(section, mode, getFeatureEnabled));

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
    const block = slot ? <div data-section-parity={slot}>{element}</div> : element;
    // The handle and its wrapper go around the block, so that the block stays as the site's stylesheets know it.
    return sortable ? (
      <SortableSection key={section.id} id={section.id} place={index + 1}>
        {block}
      </SortableSection>
    ) : (
      <React.Fragment key={section.id}>{block}</React.Fragment>
    );
  });

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && over.id !== active.id) onReorder!(String(active.id), String(over.id));
  };

  return mode === 'preview' ? (
    <div className="page-preview" onClickCapture={editing ? blockLink : undefined} onSubmitCapture={editing ? blockSubmit : undefined}>
      {sortable ? (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={onDragEnd}
          accessibility={{ screenReaderInstructions: SORT_INSTRUCTIONS }}
        >
          <SortableContext items={drawn.map((section) => section.id)} strategy={verticalListSortingStrategy}>
            {rendered}
          </SortableContext>
        </DndContext>
      ) : (
        rendered
      )}
    </div>
  ) : (
    <>{rendered}</>
  );
}
