import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BrowserRouter, useNavigate } from 'react-router-dom';
import { DocumentHead, SettingsProvider, useSettings } from './SettingsContext';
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

describe('title and meta tags of the route', () => {
  const site = { 'site.name': 'Test Site', 'site.tagline': 'Tagline der Site', 'site.url': 'https://site.test/' };
  const plainShell = '<title>Creative Space</title>';
  // A CMS page as SitePageController serves it: the shell with the page's tags stamped in.
  const stampedShell = `
    <title>Unser Angebot</title>
    <meta name="description" content="Seitenbeschreibung">
    <meta name="keywords" content="angebot">
    <meta property="og:title" content="Angebot teilen">
    <meta property="og:image" content="https://site.test/bild.png">
    <meta property="og:url" content="https://site.test/angebot">
    <link rel="canonical" href="https://site.test/angebot">
    <meta name="robots" content="noindex">`;

  const siteHead = [
    'title=Test Site',
    'description=Tagline der Site',
    'og:site_name=Test Site',
    'og:description=Tagline der Site',
    'og:url=https://site.test',
    'canonical=https://site.test',
  ].sort();
  const servedHead = [
    'title=Unser Angebot',
    'description=Seitenbeschreibung',
    'keywords=angebot',
    'robots=noindex',
    'og:site_name=Test Site',
    'og:title=Angebot teilen',
    'og:image=https://site.test/bild.png',
    'og:url=https://site.test/angebot',
    'canonical=https://site.test/angebot',
  ].sort();

  const readHead = () => [
    `title=${document.title}`,
    ...[...document.head.querySelectorAll('meta, link')].map((tag) =>
      `${tag.getAttribute('name') || tag.getAttribute('property') || tag.getAttribute('rel')}=${tag.getAttribute('content') || tag.getAttribute('href')}`),
  ].sort();

  function Visitor() {
    const navigate = useNavigate();
    const { loading } = useSettings();
    return <button type="button" onClick={() => navigate('/#about')}>{loading ? 'lädt' : 'geladen'}</button>;
  }

  async function open(path, shell) {
    window.history.pushState(null, '', path);
    document.head.innerHTML = shell;
    render(<SettingsProvider><BrowserRouter><DocumentHead /><Visitor /></BrowserRouter></SettingsProvider>);
    await screen.findByText('geladen');
  }

  beforeEach(() => {
    api.fetchSettings.mockResolvedValue({ success: true, data: site });
    api.fetchUiSettings.mockResolvedValue({ success: true, data: {} });
  });

  test('a CMS page keeps what the server stamped', async () => {
    await open('/angebot', stampedShell);
    await waitFor(() => expect(readHead()).toEqual(servedHead));
  });

  test('in-app navigation to / writes the home page tags, and going back restores the page tags', async () => {
    await open('/angebot', stampedShell);

    fireEvent.click(screen.getByRole('button'));
    await waitFor(() => expect(readHead()).toEqual(siteHead));

    window.history.back();
    await waitFor(() => expect(readHead()).toEqual(servedHead));
  });

  test.each(['/', '/unbekannt', '/blog/ein-beitrag'])('%s is not stamped and gets the site tags', async (path) => {
    await open(path, plainShell);
    await waitFor(() => expect(readHead()).toEqual(siteHead));
  });

  test('a failed settings load writes nothing', async () => {
    api.fetchSettings.mockRejectedValue(new Error('down'));
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await open('/', plainShell);

    expect(readHead()).toEqual(['title=Creative Space']);
    warnSpy.mockRestore();
  });
});
