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

  test('clicking a card applies that preset, even when it is already active (reset-to-default)', () => {
    const onApply = jest.fn();
    render(<ThemePresetPicker presets={presets} activeId="classic" onApply={onApply} />);
    fireEvent.click(screen.getByTestId('theme-preset-classic'));
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith(presets[0]);
    expect(screen.getByTestId('theme-preset-classic')).not.toBeDisabled();
  });

  test('disables every apply button while saving, but not the light/dark toggle', () => {
    render(<ThemePresetPicker presets={presets} activeId="classic" onApply={jest.fn()} saving />);
    expect(screen.getByTestId('theme-preset-classic')).toBeDisabled();
    expect(screen.getByTestId('theme-preset-ocean')).toBeDisabled();
    const classicWrap = screen.getByTestId('theme-preset-classic').closest('.tpp-card-wrap') as HTMLElement;
    expect(within(classicWrap).getByTitle('Dark-Vorschau anzeigen')).not.toBeDisabled();
  });

  test('the light/dark toggle switches the mini-mockup preview without applying anything', () => {
    const onApply = jest.fn();
    render(<ThemePresetPicker presets={presets} activeId="classic" onApply={onApply} />);
    const classicWrap = screen.getByTestId('theme-preset-classic').closest('.tpp-card-wrap') as HTMLElement;
    fireEvent.click(within(classicWrap).getByTitle('Dark-Vorschau anzeigen'));
    expect(within(classicWrap).getByTitle('Light-Vorschau anzeigen')).toBeInTheDocument();
    expect(onApply).not.toHaveBeenCalled();
  });

  test('every interactive control is a native, keyboard-reachable <button>, never nested inside another', () => {
    const { container } = render(<ThemePresetPicker presets={presets} activeId="classic" onApply={jest.fn()} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.length).toBeGreaterThan(0);
    buttons.forEach((button) => {
      expect(button.tagName).toBe('BUTTON');
      expect(button).not.toHaveAttribute('tabindex', '-1');
    });
    // Regression guard for the nested-interactive-element bug caught during design:
    // the mode-toggle must be a sibling of the apply button, never inside it.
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
