import React from 'react';
import { safeHref } from '../utils/safeUrl';

interface HeroButton {
  label?: string;
  href?: string;
}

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
 * A button without a label is not drawn: an outlined pill with nothing in it is no call to action. Both links go through `safeHref`,
 * like every URL a page holds.
 */
const HeroActions: React.FC<HeroActionsProps> = ({ primary, secondary }) => {
  if (!primary?.label && !secondary?.label) return null;
  return (
    <div className="hero-buttons">
      {primary?.label && (
        <a href={safeHref(primary.href)} className="btn btn-primary">
          <i className="fas fa-paper-plane" aria-hidden="true"></i>
          {primary.label}
        </a>
      )}
      {secondary?.label && (
        <a href={safeHref(secondary.href)} className="btn btn-secondary">
          <i className="fas fa-eye" aria-hidden="true"></i>
          {secondary.label}
        </a>
      )}
    </div>
  );
};

export default HeroActions;
