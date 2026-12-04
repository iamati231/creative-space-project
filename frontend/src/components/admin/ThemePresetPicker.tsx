import React, { useState } from 'react';
import { resolvePalette, deriveTextMuted, deriveBorder } from '../../utils/themePalette';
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
  saving?: boolean;
  /** Current saved settings - merged over the ACTIVE preset's own template so its card
   * reflects any live dark-mode/link/CTA/focus-ring overrides instead of just the static
   * preset values. Inactive cards intentionally keep showing their own template only. */
  liveSettings?: Record<string, string>;
};

/**
 * Shared preset grid for LivePreview and BrandingSettings: a real mini-mockup per card
 * (driven by the same resolvePalette used at runtime, so this never drifts from what the
 * site actually looks like), a light/dark switcher per card, and native <button>s for
 * keyboard operability + a visible focus ring (the browser's own - see ThemePresetPicker.css).
 */
function ThemePresetPicker({ presets, activeId, onApply, saving, liveSettings }: Props) {
  return (
    <div className="tpp-grid">
      {presets.map((preset) => {
        const isActive = String(preset.id).trim() === String(activeId || '').trim();
        return (
          <ThemePresetCard
            key={preset.id}
            preset={preset}
            isActive={isActive}
            onApply={onApply}
            saving={saving}
            values={isActive && liveSettings ? { ...preset.values, ...liveSettings } : preset.values}
          />
        );
      })}
    </div>
  );
}

function ThemePresetCard({ preset, isActive, onApply, saving, values }: {
  preset: ThemePreset;
  isActive: boolean;
  onApply: (preset: ThemePreset) => void;
  saving?: boolean;
  values?: Record<string, string>;
}) {
  const [mode, setMode] = useState<'light' | 'dark'>('light');
  const palette = resolvePalette(values || {});
  const p = palette[mode];
  const textMuted = deriveTextMuted(mode, p.text, p.background);
  const border = deriveBorder(mode, p.background, p.text);
  const fontName = (values?.['branding.fontHeading'] || 'Sans-Serif').split(',')[0].trim();

  return (
    <div className={`tpp-card-wrap ${isActive ? 'active' : ''}`}>
      <button
        type="button"
        className="tpp-mode-toggle"
        onClick={() => setMode((m) => (m === 'light' ? 'dark' : 'light'))}
        title={mode === 'light' ? 'Dark-Vorschau anzeigen' : 'Light-Vorschau anzeigen'}
      >
        <i className={`fas ${mode === 'light' ? 'fa-moon' : 'fa-sun'}`}></i>
      </button>

      <button
        type="button"
        className="tpp-card"
        onClick={() => onApply(preset)}
        disabled={saving}
        aria-pressed={isActive}
        data-testid={`theme-preset-${preset.id}`}
      >
        {isActive && (
          <span className="tpp-active-badge"><i className="fas fa-check"></i> Aktiv</span>
        )}

        <span className="tpp-mockup" style={{ background: p.background, border: `1px solid ${border}` }}>
          <span className="tpp-mockup-header" style={{ background: p.surface, borderBottom: `1px solid ${border}` }}>
            <span className="tpp-mockup-logo" style={{ background: p.primary }} />
            <span className="tpp-mockup-nav">
              <span style={{ background: textMuted }} />
              <span style={{ background: textMuted }} />
              <span style={{ background: textMuted }} />
            </span>
          </span>
          <span className="tpp-mockup-body">
            <span className="tpp-mockup-title" style={{ background: p.text }} />
            <span className="tpp-mockup-text" style={{ background: textMuted }} />
            <span className="tpp-mockup-cta" style={{ background: p.ctaBackground, color: p.ctaText }}>
              Button
            </span>
          </span>
          <span className="tpp-mockup-cards">
            <span style={{ borderTopColor: p.primary, background: p.surface }} />
            <span style={{ borderTopColor: p.secondary, background: p.surface }} />
            <span style={{ borderTopColor: p.accent, background: p.surface }} />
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
    </div>
  );
}

export default ThemePresetPicker;
