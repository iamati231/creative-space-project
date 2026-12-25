import React, { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import type { Announcements, CollisionDetection, DragEndEvent, KeyboardCoordinateGetter, UniqueIdentifier } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { useSettings } from '../context/SettingsContext';
import { definitionOf } from './registry';
import { isDrawn } from './drawn';
import { SectionRenderer, SectionRendererProps } from './SectionRenderer';
import SectionBoundary from './SectionBoundary';
import { EditModeContext } from './EditModeContext';
import SectionLibraryPanel from '../components/admin/SectionLibraryPanel';
import { ignoreHeldEnter } from '../utils/ignoreHeldEnter';
import type { SectionType } from './schema';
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
  /** A section was moved, by its handle or its buttons, to the place of another. Without it an editable preview has no section controls. */
  onReorder?: (activeId: string, overId: string) => void;
  /** Another variant was chosen in the controls of a section. Without it they offer no choice. */
  onVariantChange?: (sectionId: string, variant: string) => void;
  /** A section is to be removed, and the user has agreed. Without it there is no button for that. */
  onRemoveSection?: (sectionId: string) => void;
  /** A copy of a section is wanted, right behind it. Without it there is no button for that. */
  onDuplicateSection?: (sectionId: string) => void;
  /**
   * A section chosen in the library is wanted after the section `afterSectionId`, or first (`null`). Without it, or without the sort
   * controls, there is no place to add one.
   */
  onAddSection?: (afterSectionId: string | null, type: SectionType, variant: string) => void;
}

// dnd-kit's own instructions are English.
const SORT_INSTRUCTIONS = {
  draggable: 'Zum Verschieben die Leertaste drücken, mit den Pfeiltasten bewegen, mit der Leertaste ablegen, mit Escape abbrechen.',
};

// An arrow moves a section one place. Not by dnd-kit's sortableKeyboardCoordinates: it chooses among the places beyond the top edge
// of the moved section, and a tall one still covers places it has passed, so it goes back and forth.
const sectionKeyboardCoordinates: KeyboardCoordinateGetter = (event, { context: { active, over, droppableRects, collisionRect } }) => {
  const step = event.code === 'ArrowDown' ? 1 : event.code === 'ArrowUp' ? -1 : 0;
  const own = active?.data.current?.sortable;
  if (!step || !own || !collisionRect) return;
  // The arrow must not scroll the page as well.
  event.preventDefault();
  const at = over?.data.current?.sortable ?? own;
  const rect = droppableRects.get(at.items[at.index + step]);
  // Where the list will draw it: bottom on bottom below its own place, top on top above it.
  return rect && { x: rect.left, y: at.index + step > own.index ? rect.bottom - collisionRect.height : rect.top };
};

// The centre of a section far taller than its target stays nearer its own place, which `closestCenter` reads as no move. So by
// keyboard the edge that was lined up decides; a pointer has coordinates and goes by the centres.
const sectionCollision: CollisionDetection = (args) => {
  const own = args.droppableRects.get(args.active.id);
  if (args.pointerCoordinates || !own) return closestCenter(args);
  const edge = args.collisionRect.top > own.top ? 'bottom' : 'top';
  return Array.from(args.droppableRects, ([id, rect]) => ({ id, away: Math.abs(rect[edge] - args.collisionRect[edge]) })).sort(
    (a, b) => a.away - b.away,
  );
};

/** Brings a section into view, given its controls bar. */
function showSection(bar: Element) {
  // The section, as far as it fits, then its controls: of a section taller than the screen the first alone can leave them off it.
  bar.parentElement!.scrollIntoView({ block: 'nearest' });
  bar.scrollIntoView({ block: 'nearest' });
}

/** A section of the sortable preview. `place` counts the drawn sections from 1 and names the controls; `above` and `below` are its drawn neighbours. */
function SortableSection({ id, place, above, below, onReorder, actions, children }: {
  id: string;
  place: number;
  above?: string;
  below?: string;
  onReorder: (activeId: string, overId: string) => void;
  /** The other controls of the section, after the move buttons. */
  actions: React.ReactNode;
  children: React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  // One place without dragging (WCAG 2.5.7). At an end the button is `aria-disabled`, not `disabled`: that would lose the focus.
  const move = (direction: 'oben' | 'unten', arrow: string, to: string | undefined) => (
    <button
      type="button"
      aria-label={`Section ${place} nach ${direction} verschieben`}
      aria-disabled={to === undefined || undefined}
      onClick={({ currentTarget }) => {
        if (to === undefined) return;
        // The move is drawn at once, so that the view can follow the section to where it has gone.
        flushSync(() => onReorder(id, to));
        showSection(currentTarget.parentElement!);
      }}
    >
      {arrow}
    </button>
  );
  return (
    <div
      ref={setNodeRef}
      className={isDragging ? 'pe-section pe-section--dragging' : 'pe-section'}
      // Moved and never scaled, as the sections differ in height.
      style={{ transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined, transition }}
    >
      <div className="pe-section-controls">
        <button
          type="button"
          className="pe-drag-handle"
          aria-label={`Section ${place} verschieben`}
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          // A button that moves the focus here while Enter is held sends its repeats here: they pick nothing up.
          onKeyDown={(event) => {
            if (!event.repeat) listeners?.onKeyDown(event);
          }}
        >
          <i className="fas fa-grip-vertical" aria-hidden="true" />
        </button>
        {move('oben', '↑', above)}
        {move('unten', '↓', below)}
        {actions}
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
export function PageRenderer({
  page, mode, loading = false, editable = false, onSectionsChange, onReorder, onVariantChange, onRemoveSection, onDuplicateSection,
  onAddSection,
}: PageRendererProps) {
  const { getFeatureEnabled } = useSettings();
  const editing = mode === 'preview' && editable && onSectionsChange !== undefined;
  const sortable = editing && onReorder !== undefined;
  const sensors = useSensors(
    useSensor(PointerSensor),
    // dnd-kit asks for a smooth scroll unless told otherwise, and an arrow pressed while that runs is lost.
    useSensor(KeyboardSensor, { coordinateGetter: sectionKeyboardCoordinates, scrollBehavior: 'instant' }),
  );
  // The section a drag was over when it last read out a place. Its first `over` is the picked-up one, whose words must not replace the pickup's.
  const readOver = useRef<UniqueIdentifier>(null);
  // What a button did. `count` keys the text: the same words again are a new node, and are read again.
  const [said, setSaid] = useState({ text: '', count: 0 });
  const say = (text: string) => setSaid(({ count }) => ({ text, count: count + 1 }));
  // The preview's root: what takes the focus after a removal, a copy or an addition is looked up in it.
  const root = useRef<HTMLDivElement>(null);
  // While the library is open: the section to add after (`null`: first), and the button to give the focus back to.
  const [adding, setAdding] = useState<{ after: string | null; opener: HTMLElement } | null>(null);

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

  /** The words for the place of the drawn section `id`, which a section moved to it takes. */
  const placeOf = (id: UniqueIdentifier) => `Section an Position ${drawn.findIndex((section) => section.id === id) + 1} von ${drawn.length}`;

  // dnd-kit gives no way to say something in its own region, so the buttons have one of their own.
  const moveByButton = (activeId: string, overId: string) => {
    say(placeOf(overId));
    onReorder!(activeId, overId);
  };

  /**
   * After a removal, a copy or an addition: the focus goes to the handle of the drawn section at `index` (of the last one, if there is none
   * there), which is brought into view; with no section left, to what says so. Never to the body.
   */
  const focusSection = (index: number) => {
    const handles = root.current!.querySelectorAll<HTMLElement>('.pe-drag-handle');
    const handle = handles[Math.min(index, handles.length - 1)];
    if (handle) {
      handle.focus({ preventScroll: true });
      showSection(handle.parentElement!);
    } else {
      root.current!.querySelector<HTMLElement>('.pe-empty')!.focus();
    }
  };

  const removeByButton = (id: string, index: number) => {
    if (!window.confirm('Section wirklich entfernen?')) return;
    // Drawn at once, so that the focus can go to what is there afterwards.
    flushSync(() => {
      say(`${placeOf(id)} entfernt.`);
      onRemoveSection!(id);
    });
    focusSection(index);
  };

  // The copy stands right behind the original, so it is the next one drawn.
  const duplicateByButton = (id: string, index: number) => {
    flushSync(() => {
      say(`Section an Position ${index + 2} von ${drawn.length + 1} dupliziert.`);
      onDuplicateSection!(id);
    });
    focusSection(index + 1);
  };

  const addFromLibrary = (type: SectionType, variant: string) => {
    const { after } = adding!;
    const index = after === null ? 0 : drawn.findIndex((section) => section.id === after) + 1;
    // Closed and drawn at once, so that the focus can go to the new section.
    flushSync(() => {
      setAdding(null);
      onAddSection!(after, type, variant);
    });
    focusSection(index);
    // Later: under the dialog the live region was inert, and what changes in the same step as that ends is not read.
    setTimeout(() => say(`Section an Position ${index + 1} von ${drawn.length + 1} eingefügt.`), 100);
  };

  const closeLibrary = () => {
    flushSync(() => setAdding(null));
    adding!.opener.focus();
  };

  // A row of its own, never over content.
  const insertRow = (after: string | null, where: string) => (
    <div className="pe-insert">
      <button type="button" aria-label={`Section hinzufügen ${where}`} onKeyDown={ignoreHeldEnter} onClick={({ currentTarget }) => setAdding({ after, opener: currentTarget })}>
        Section hinzufügen
      </button>
    </div>
  );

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
      // While editing, another variant starts afresh: nothing that failed or was open in the old one carries over.
      <SectionBoundary key={editing ? section.variant : undefined} label={`section "${section.id}" (${section.type})`} resetKey={section.content}>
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
    if (!sortable) return <React.Fragment key={section.id}>{block}</React.Fragment>;
    const { allowedVariants } = definitionOf(section.type)!;
    const actions = (
      <>
        {onVariantChange && allowedVariants.length > 1 && (
          <label>
            Variante
            <select aria-label={`Variante für Section ${index + 1}`} value={section.variant} onChange={(event) => onVariantChange(section.id, event.target.value)}>
              {allowedVariants.map((variant) => (
                <option key={variant}>{variant}</option>
              ))}
            </select>
          </label>
        )}
        {/* No second contact form, whose labels would point at the first one's fields (fixed ids), and no second blog post, never read. */}
        {onDuplicateSection && section.type !== 'blog-post' && section.type !== 'contact' && (
          <button type="button" aria-label={`Section ${index + 1} duplizieren`} onClick={() => duplicateByButton(section.id, index)}>
            Duplizieren
          </button>
        )}
        {/* Not for the blog post of a BLOG_POST page, which would put it back empty. On another page nothing else removes one. */}
        {onRemoveSection && (section.type !== 'blog-post' || page.type !== 'BLOG_POST') && (
          <button type="button" aria-label={`Section ${index + 1} entfernen`} onClick={() => removeByButton(section.id, index)}>
            Entfernen
          </button>
        )}
      </>
    );
    // The controls and their wrapper go around the block, so that the block stays as the site's stylesheets know it.
    return (
      <SortableSection key={section.id} id={section.id} place={index + 1} above={drawn[index - 1]?.id} below={drawn[index + 1]?.id} onReorder={moveByButton} actions={actions}>
        {block}
        {/* In the wrapper of the section, so that it moves with it. */}
        {onAddSection && insertRow(section.id, `nach Section ${index + 1}`)}
      </SortableSection>
    );
  });

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && over.id !== active.id) onReorder!(String(active.id), String(over.id));
  };

  // dnd-kit's own announcements are English. The drop names the place again: without new words it is not heard that the section has landed.
  const announcements: Announcements = {
    onDragStart: ({ active }) => {
      readOver.current = active.id;
      return `${placeOf(active.id)} aufgenommen.`;
    },
    onDragOver: ({ over }) => {
      if (!over || over.id === readOver.current) return;
      readOver.current = over.id;
      return placeOf(over.id);
    },
    onDragEnd: ({ active, over }) => `${placeOf(over?.id ?? active.id)} abgelegt.`,
    onDragCancel: ({ active }) => `Verschieben abgebrochen, ${placeOf(active.id)}.`,
  };

  return mode === 'preview' ? (
    <>
      <div ref={root} className="page-preview" onClickCapture={editing ? blockLink : undefined} onSubmitCapture={editing ? blockSubmit : undefined}>
        {sortable ? (
          <>
            {onAddSection && insertRow(null, 'am Anfang')}
            <DndContext
              sensors={sensors}
              collisionDetection={sectionCollision}
              onDragEnd={onDragEnd}
              accessibility={{ announcements, screenReaderInstructions: SORT_INSTRUCTIONS }}
            >
              <SortableContext items={drawn.map((section) => section.id)} strategy={verticalListSortingStrategy}>
                {rendered}
              </SortableContext>
            </DndContext>
            {drawn.length === 0 && (
              <p className="pe-empty" tabIndex={-1}>
                Keine sichtbaren Sections.
              </p>
            )}
            <div className="pe-announcer" role="status" aria-live="polite" aria-atomic="true">
              <span key={said.count}>{said.text}</span>
            </div>
          </>
        ) : (
          rendered
        )}
      </div>
      {/* After the sections: its tiles repeat element ids of real ones. Outside the preview, whose site styles are not for a dialog. */}
      {adding && (
        <SectionLibraryPanel hasContact={page.sections.some((section) => section.type === 'contact')} onChoose={addFromLibrary} onClose={closeLibrary} />
      )}
    </>
  ) : (
    <>{rendered}</>
  );
}
