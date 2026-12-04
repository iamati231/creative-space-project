import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, fireEvent, within } from '@testing-library/react';
import ThemePresetPicker, { ThemePreset } from './ThemePresetPicker';

const presets: ThemePreset[] = [
  {
    id: 'classic',
    label: 'Classic Indigo',
    description: 'Klarer Business-Look in Indigo.',
    values: {
      'branding.primaryColor': '#6366F1',
      'branding.backgroundColor': '#F8FAFC',
      'branding.textColor': '#0F172A',
    },
  },
  {
    id: 'ocean',
    label: 'Ocean',
    description: 'Ruhiges Blau.',
    values: {
      'branding.primaryColor': '#0369A1',
      'branding.backgroundColor': '#F0F9FF',
      'branding.textColor': '#0C4A6E',
    },
  },
];

describe('ThemePresetPicker', () => {
  test('renders one card per preset with label and description', () => {
    render(<ThemePresetPicker presets={presets} activeId="classic" onApply={jest.fn()} />);
    expect(screen.getByText('Classic Indigo')).toBeInTheDocument();
    expect(screen.getByText('Klarer Business-Look in Indigo.')).toBeInTheDocument();
    expect(screen.getByText('Ocean')).toBeInTheDocument();
  });

  test('marks only the active preset, via aria-pressed and the Aktiv badge', () => {
    render(<ThemePresetPicker presets={presets} activeId="ocean" onApply={jest.fn()} />);
    const active = screen.getByTestId('theme-preset-ocean');
    const inactive = screen.getByTestId('theme-preset-classic');
    expect(active).toHaveAttribute('aria-pressed', 'true');
    expect(inactive).toHaveAttribute('aria-pressed', 'false');
    expect(within(active).getByText(/Aktiv/)).toBeInTheDocument();
    expect(within(inactive).queryByText(/Aktiv/)).not.toBeInTheDocument();
  });

  test('clicking an inactive card calls onApply; clicking the active card does not', () => {
    const onApply = jest.fn();
    render(<ThemePresetPicker presets={presets} activeId="classic" onApply={onApply} />);
    // clicking inactive → applies
    fireEvent.click(screen.getByTestId('theme-preset-ocean'));
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith(presets[1]);
    // clicking active → no-op (no second call)
    fireEvent.click(screen.getByTestId('theme-preset-classic'));
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  test('reset button on active card calls onReset, not onApply', () => {
    const onApply = jest.fn();
    const onReset = jest.fn();
    render(<ThemePresetPicker presets={presets} activeId="classic" onApply={onApply} onReset={onReset} />);
    const resetBtn = screen.getByTitle('„Classic Indigo" auf Standardwerte zurücksetzen');
    fireEvent.click(resetBtn);
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(onReset).toHaveBeenCalledWith(presets[0]);
    expect(onApply).not.toHaveBeenCalled();
  });

  test('reset button does not appear when onReset is not provided', () => {
    render(<ThemePresetPicker presets={presets} activeId="classic" onApply={jest.fn()} />);
    expect(screen.queryByRole('button', { name: /zurücksetzen/i })).not.toBeInTheDocument();
  });

  test('reset button does not appear on inactive cards', () => {
    render(<ThemePresetPicker presets={presets} activeId="classic" onApply={jest.fn()} onReset={jest.fn()} />);
    // only one reset button – for the active card; ocean has none
    const resetBtns = screen.queryAllByTitle(/auf Standardwerte/);
    expect(resetBtns).toHaveLength(1);
    expect(resetBtns[0]).toHaveAttribute('title', '„Classic Indigo" auf Standardwerte zurücksetzen');
  });

  test('disables every apply button while saving, but not the shared mode toggle', () => {
    render(<ThemePresetPicker presets={presets} activeId="classic" onApply={jest.fn()} saving />);
    expect(screen.getByTestId('theme-preset-classic')).toBeDisabled();
    expect(screen.getByTestId('theme-preset-ocean')).toBeDisabled();
    expect(screen.getByTitle('Hellen Modus vorschauen')).not.toBeDisabled();
    expect(screen.getByTitle('Dunklen Modus vorschauen')).not.toBeDisabled();
  });

  test('the shared Light/Dark toggle switches the preview mode without calling onApply', () => {
    const onApply = jest.fn();
    render(<ThemePresetPicker presets={presets} activeId="classic" onApply={onApply} />);
    const darkBtn = screen.getByTitle('Dunklen Modus vorschauen');
    expect(darkBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(darkBtn);
    expect(darkBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTitle('Hellen Modus vorschauen')).toHaveAttribute('aria-pressed', 'false');
    expect(onApply).not.toHaveBeenCalled();
  });

  test('every interactive control is a native <button>, never nested inside another', () => {
    const { container } = render(
      <ThemePresetPicker presets={presets} activeId="classic" onApply={jest.fn()} onReset={jest.fn()} />
    );
    const buttons = screen.getAllByRole('button');
    expect(buttons.length).toBeGreaterThan(0);
    buttons.forEach((button) => {
      expect(button.tagName).toBe('BUTTON');
      expect(button).not.toHaveAttribute('tabindex', '-1');
    });
    // The reset button is a sibling of .tpp-card, never nested inside it.
    expect(container.querySelector('.tpp-card .tpp-reset-btn')).toBeNull();
    // No per-card mode toggle inside the card (old design artifact).
    expect(container.querySelector('.tpp-card .tpp-mode-toggle')).toBeNull();
  });

  test('the active card reflects live saved overrides; inactive cards keep their own template', () => {
    const liveSettings = { 'branding.primaryColor': '#FF0000' };
    render(<ThemePresetPicker presets={presets} activeId="classic" onApply={jest.fn()} liveSettings={liveSettings} />);
    const activeCard = screen.getByTestId('theme-preset-classic');
    const inactiveCard = screen.getByTestId('theme-preset-ocean');
    expect(within(activeCard).getByTitle('Primary')).toHaveStyle({ background: 'rgb(255, 0, 0)' });
    expect(within(inactiveCard).getByTitle('Primary')).toHaveStyle({ background: 'rgb(3, 105, 161)' });
  });

  test('the stylesheet never suppresses the focus-visible outline', () => {
    const css = fs.readFileSync(path.join(__dirname, 'ThemePresetPicker.css'), 'utf8');
    expect(css).not.toMatch(/outline\s*:\s*(none|0)\b/i);
  });
});
