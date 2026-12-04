import React, { useState } from 'react';
import { resolvePalette, deriveTextMuted } from '../../utils/themePalette';
import './ThemePresetPicker.css';

export type ThemePreset = {
  id: string;
  label: string;
  description: string;
  values?: Record<string, string>;
};

type Props = {
  presets: ThemePreset[];
  activeId: string;
  onApply: (preset: ThemePreset) => void;
  /** Called when the user explicitly clicks the Reset button on the active card. */
  onReset?: (preset: ThemePreset) => void;
  saving?: boolean;
  /** Current saved settings merged over the ACTIVE preset's values so its card reflects
   *  live dark-mode/link/CTA overrides. Inactive cards keep their own template. */
  liveSettings?: Record<string, string>;
  /** Compact layout for narrow containers such as the Live Preview sidebar. */
  compact?: boolean;
};

/**
 * Shared preset grid for LivePreview and BrandingSettings.
 * - One shared Light/Dark toggle above all five cards (preview only, never persists).
 * - Clicking an already-active card does nothing — reset is an explicit separate action.
 * - Native <button>s throughout; no nested interactive elements.
 */
function ThemePresetPicker({ presets, activeId, onApply, onReset, saving, liveSettings, compact }: Props) {
  const [mode, setMode] = useState<'light' | 'dark'>('light');

  return (
    <div className={`tpp-root${compact ? ' tpp-compact' : ''}`}>
      <div className="tpp-toolbar">
        <span className="tpp-toolbar-label">Vorschau</span>
        <div className="tpp-mode-seg" role="group" aria-label="Vorschau-Modus">
          <button
            type="button"
            className={`tpp-mode-btn${mode === 'light' ? ' active' : ''}`}
            onClick={() => setMode('light')}
            aria-pressed={mode === 'light'}
            title="Hellen Modus vorschauen"
          >
            <i className="fas fa-sun" aria-hidden="true"></i> Hell
          </button>
          <button
            type="button"
            className={`tpp-mode-btn${mode === 'dark' ? ' active' : ''}`}
            onClick={() => setMode('dark')}
            aria-pressed={mode === 'dark'}
            title="Dunklen Modus vorschauen"
          >
            <i className="fas fa-moon" aria-hidden="true"></i> Dunkel
          </button>
        </div>
      </div>

      <div className="tpp-grid">
        {presets.map((preset) => {
          const isActive = String(preset.id).trim() === String(activeId || '').trim();
          return (
            <ThemePresetCard
              key={preset.id}
              preset={preset}
              isActive={isActive}
              mode={mode}
              onApply={onApply}
              onReset={onReset}
              saving={saving}
              values={isActive && liveSettings ? { ...preset.values, ...liveSettings } : preset.values}
            />
          );
        })}
      </div>
    </div>
  );
}

function ThemePresetCard({
  preset,
  isActive,
  mode,
  onApply,
  onReset,
  saving,
  values,
}: {
  preset: ThemePreset;
  isActive: boolean;
  mode: 'light' | 'dark';
  onApply: (preset: ThemePreset) => void;
  onReset?: (preset: ThemePreset) => void;
  saving?: boolean;
  values?: Record<string, string>;
}) {
  const palette = resolvePalette(values || {});
  const p = palette[mode];
  const textMuted = deriveTextMuted(mode, p.text, p.background);
  const border = p.border;
  const fontName = (values?.['branding.fontHeading'] || 'Sans-Serif').split(',')[0].trim();
  const radius = values?.['branding.radiusBase'] || '8px';

  return (
    <div className={`tpp-card-wrap${isActive ? ' active' : ''}`}>
      {/*
       * Full-card apply button. Clicking the ACTIVE card is a deliberate no-op:
       * accidental re-clicks must not silently reset custom overrides. Use the
       * explicit Reset button below instead.
       */}
      <button
        type="button"
        className="tpp-card"
        onClick={isActive ? undefined : () => onApply(preset)}
        disabled={saving}
        aria-pressed={isActive}
        data-testid={`theme-preset-${preset.id}`}
        aria-label={isActive ? `${preset.label} (aktiv)` : `${preset.label} anwenden`}
        style={{ cursor: isActive ? 'default' : undefined }}
      >
        {isActive && (
          <span className="tpp-active-badge" aria-hidden="true">
            <i className="fas fa-check"></i> Aktiv
          </span>
        )}

        {/* Mini-website thumbnail — block elements so the background fills fully */}
        <span className="tpp-mockup" style={{ background: p.background, borderBottom: `1px solid ${border}` }}>
          <span className="tpp-mockup-header" style={{ background: p.surface, borderBottom: `1px solid ${border}` }}>
            <span className="tpp-mockup-logo" style={{ background: p.primary }} />
            <span className="tpp-mockup-nav">
              <span style={{ background: textMuted }} />
              <span style={{ background: textMuted }} />
              <span style={{ background: textMuted }} />
            </span>
          </span>

          <span className="tpp-mockup-body">
            <span className="tpp-mockup-title" style={{ background: p.text, borderRadius: radius }} />
            <span className="tpp-mockup-subtitle" style={{ background: textMuted }} />
            <span
              className="tpp-mockup-cta"
              style={{ background: p.ctaBackground, color: p.ctaText, borderRadius: radius }}
            >
              CTA
            </span>
          </span>

          <span className="tpp-mockup-cards">
            <span style={{ background: p.surface, borderTop: `2px solid ${p.primary}` }} />
            <span style={{ background: p.surface, borderTop: `2px solid ${p.secondary}` }} />
            <span style={{ background: p.surface, borderTop: `2px solid ${p.accent}` }} />
          </span>
        </span>

        <span className="tpp-body">
          <span className="tpp-swatches">
            <span style={{ background: p.primary }} title="Primary" />
            <span style={{ background: p.secondary }} title="Secondary" />
            <span style={{ background: p.accent }} title="Accent" />
            <span className="tpp-font-badge">{fontName}</span>
          </span>
          <strong className="tpp-label">{preset.label}</strong>
          <span className="tpp-desc">{preset.description}</span>
        </span>
      </button>

      {/* Explicit reset — separate sibling button, never nested inside the card button */}
      {isActive && onReset && (
        <button
          type="button"
          className="tpp-reset-btn"
          onClick={() => onReset(preset)}
          disabled={saving}
          title={`„${preset.label}" auf Standardwerte zurücksetzen`}
        >
          <i className="fas fa-undo-alt" aria-hidden="true"></i> Zurücksetzen
        </button>
      )}
    </div>
  );
}

export default ThemePresetPicker;
