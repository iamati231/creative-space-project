import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { SettingsProvider, useSettings } from './SettingsContext';
import api from '../services/api';

jest.mock('../services/api');

function Probe() {
  const { getSetting, getUiSetting } = useSettings();
  getSetting('does.not.exist');
  getUiSetting('branding', 'also.missing');
  return null;
}

test('getSetting/getUiSetting warn on an unknown key once settings have loaded', async () => {
  api.fetchSettings.mockResolvedValue({ success: true, data: { 'site.name': 'X' } });
  api.fetchUiSettings.mockResolvedValue({ success: true, data: { branding: {} } });
  const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

  render(<SettingsProvider><Probe /></SettingsProvider>);

  await waitFor(() => expect(warnSpy).toHaveBeenCalled());
  const messages = warnSpy.mock.calls.map(([msg]) => msg);
  expect(messages.some((msg) => /does\.not\.exist/.test(msg))).toBe(true);
  expect(messages.some((msg) => /branding\.also\.missing/.test(msg))).toBe(true);

  warnSpy.mockRestore();
});

test('getSetting/getUiSetting do not warn for a known key', async () => {
  api.fetchSettings.mockResolvedValue({ success: true, data: { 'site.name': 'Known Site' } });
  api.fetchUiSettings.mockResolvedValue({ success: true, data: { branding: { 'header.variant': 'classic' } } });
  const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

  function KnownProbe() {
    const { getSetting, getUiSetting } = useSettings();
    return <div>{getSetting('site.name')}|{getUiSetting('branding', 'header.variant')}</div>;
  }

  render(<SettingsProvider><KnownProbe /></SettingsProvider>);
  await screen.findByText('Known Site|classic');

  expect(warnSpy).not.toHaveBeenCalled();
  warnSpy.mockRestore();
});
