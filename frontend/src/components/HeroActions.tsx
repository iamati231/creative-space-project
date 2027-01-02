import React from 'react';
import { Editable } from '../sections/Editable';
import { useEditing } from '../sections/EditModeContext';
import { LinkTarget } from '../sections/LinkTarget';
import { safeHref } from '../utils/safeUrl';

interface HeroButton {
  label?: string;
  href?: string;
}

const NOWHERE = 'Ohne Ziel führt der Button nirgendwohin.';

interface HeroActionsProps {
  primary?: HeroButton;
  secondary?: HeroButton;
}

/**
 * The call-to-action buttons of a hero: one component for every layout of it (default, split, editorial, bento), so that they are the
 * same button in all of them. Their size, spacing and arrangement are the one rule `.hero-buttons` in App.css: the same width and
 * height, side by side where the room of the container allows it and stacked where it does not (the grid there fits as many columns
 * as the container has room for, so it answers to the container, not to the screen).
 *
 * The icon in front of a label is decoration: it is hidden from a screen reader (with the icon font its glyph is generated content, which the
 * browser would put into the name of the link), and the label alone is the name of the button.
 *
 * A button without a label is not drawn: an outlined pill with nothing in it is no call to action. In the editor every button the content
 * has is drawn all the same, so that its label can be typed, also again after it was cleared. Both links go through `safeHref`, like every
 * URL a page holds. The editor's target fields stand after the row: its grid draws every child as a button.
 */
const HeroActions: React.FC<HeroActionsProps> = ({ primary, secondary }) => {
  const editing = useEditing();
  const showPrimary = !!(primary?.label || (editing && primary));
  const showSecondary = !!(secondary?.label || (editing && secondary));
  if (!showPrimary && !showSecondary) return null;
  return (
    <>
      <div className="hero-buttons">
        {showPrimary && (
          <a href={safeHref(primary?.href)} className="btn btn-primary">
            <i className="fas fa-paper-plane" aria-hidden="true"></i>
            <Editable path="buttons.primary.label" placeholder="Erster Button">{primary?.label}</Editable>
          </a>
        )}
        {showSecondary && (
          <a href={safeHref(secondary?.href)} className="btn btn-secondary">
            <i className="fas fa-eye" aria-hidden="true"></i>
            <Editable path="buttons.secondary.label" placeholder="Zweiter Button">{secondary?.label}</Editable>
          </a>
        )}
      </div>
      {showPrimary && <LinkTarget path="buttons.primary.href" value={primary?.href} name="Erster Button" whenEmpty={NOWHERE} />}
      {showSecondary && <LinkTarget path="buttons.secondary.href" value={secondary?.href} name="Zweiter Button" whenEmpty={NOWHERE} />}
    </>
  );
};

export default HeroActions;
