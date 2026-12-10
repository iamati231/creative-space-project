import React from 'react';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SectionRenderer } from './SectionRenderer';

// An empty context: whatever a section shows, it was given through its props.
jest.mock('../context/ContentContext', () => ({ useContent: () => ({}) }));
jest.mock('../context/SettingsContext', () => ({
  useSettings: () => ({
    getContactNumber: (_key: string, fallback: number) => fallback,
    getUiSetting: (_group: string, _key: string, fallback: string) => fallback,
    getFeatureEnabled: (_key: string, fallback: boolean) => fallback,
  }),
}));
jest.mock('../services/api', () => ({ __esModule: true, default: {}, submitContact: jest.fn() }));

const renderSection = (props: Record<string, unknown>) =>
  render(<MemoryRouter><SectionRenderer {...(props as any)} /></MemoryRouter>);

const BUILT_IN = ['hero', 'about', 'services', 'portfolio', 'blog', 'contact'];

describe('SectionRenderer', () => {
  it.each(BUILT_IN)('%s: the anchor is the element id of the section', (type) => {
    const { container } = renderSection({ type, variant: 'default', anchor: 'mein-anker', content: {} });
    expect(container.querySelector('section')).toHaveAttribute('id', 'mein-anker');
  });

  it.each(['text', 'cards'])('custom/%s: the anchor is the element id of the section', (variant) => {
    const { container } = renderSection({ type: 'custom', variant, anchor: 'mein-anker', content: {} });
    expect(container.querySelector('section')).toHaveAttribute('id', 'mein-anker');
  });

  it.each(BUILT_IN)('%s: without an anchor the section keeps the id it has always had', (type) => {
    const { container } = renderSection({ type, variant: 'default', content: {} });
    expect(container.querySelector('section')).toHaveAttribute('id', type);
  });

  it('shows the loading state of a section that has one only when the page says it is loading', () => {
    const idle = renderSection({ type: 'services', variant: 'default', content: {} });
    expect(idle.queryByText(/wird geladen/i)).toBeNull();
    idle.unmount();
    expect(renderSection({ type: 'services', variant: 'default', content: {}, loading: true }).getByText(/wird geladen/i)).toBeInTheDocument();
  });

  it('skips a section of a type this build does not know, and says so', () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { container } = renderSection({ type: 'carousel', variant: 'default', content: {} });
    expect(container).toBeEmptyDOMElement();
    expect(error).toHaveBeenCalledWith(expect.stringContaining('carousel'));
    error.mockRestore();
  });

  // Stored data names the type, and every object inherits names of its own: none of them is a section type.
  describe('a type that every object inherits', () => {
    const INHERITED = Object.getOwnPropertyNames(Object.prototype);
    let error: jest.SpyInstance;
    beforeEach(() => {
      error = jest.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => error.mockRestore());

    it('includes the names a review named: constructor, toString and __proto__', () => {
      expect(INHERITED).toEqual(expect.arrayContaining(['constructor', 'toString', '__proto__']));
    });

    it.each(INHERITED)('is as unknown as any other type: a section of the type "%s" is skipped and logged', (type) => {
      const { container } = renderSection({ type, variant: 'default', content: {} });
      expect(container).toBeEmptyDOMElement();
      expect(error).toHaveBeenCalledWith(expect.stringContaining(`unknown section type "${type}"`));
    });
  });
});
