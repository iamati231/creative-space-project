import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Hero from './Hero';
import About from './About';
import Contact from './Contact';
import CustomSection from './CustomSection';
import Footer from './Footer';
import Portfolio from './Portfolio';
import Blog from './Blog';
import BlogDetailPage from './BlogDetailPage';
import ResponsiveImage from './ResponsiveImage';
import { SectionRenderer } from '../sections/SectionRenderer';

// Stored content is not trusted at render time (#XSS): hrefs, image sources and CSS backgrounds that come from
// settings, translations or pages go through utils/safeUrl before they reach an element. The values below are what an
// attacker (or a careless edit) could have stored. The section components take their content as props (#34b), so the
// tests hand it over directly; the footer and the blog posts still come from the contexts mocked below.

let mockContent: any = {};
let mockFooterVariant = 'minimal';

jest.mock('../services/api', () => ({ submitContact: jest.fn() }));
jest.mock('../context/ContentContext', () => ({ useContent: () => mockContent }));
jest.mock('../context/SettingsContext', () => ({
  useSettings: () => ({
    getContactNumber: (_key: string, fallback: number) => fallback,
    getUiSetting: (_group: string, key: string, fallback: string) => (key === 'footer.variant' ? mockFooterVariant : fallback),
    getFeatureEnabled: (_key: string, fallback: boolean) => fallback,
  }),
}));

const SCRIPT = 'javascript:window.__xss=1';
const OBFUSCATED = '  JaVa\tScRiPt:window.__xss=1';
const DATA_HTML = 'data:text/html,<script>window.__xss=1</script>';
const VBSCRIPT = 'vbscript:msgbox(1)';

/** What a browser would follow or fetch from this tree, with the characters its URL parser drops removed. */
function urlsIn(root: ParentNode): string[] {
  return Array.from(root.querySelectorAll('*'))
    .flatMap((el) => ['href', 'src', 'srcset', 'poster', 'action', 'formaction', 'style'].map((name) => el.getAttribute(name)))
    .filter((value): value is string => Boolean(value))
    .map((value) => value.replace(/[\s\u0000-\u001f\u200b-\u200f]/g, '').toLowerCase());
}

function expectNoScriptUrls(root: ParentNode) {
  expect(urlsIn(root).filter((url) => /(javascript|vbscript|data|blob|file):/.test(url))).toEqual([]);
}

describe('Hero', () => {
  const content = (primary: string, secondary: string) => ({
    title: 'Titel',
    subtitle: 'Untertitel',
    buttons: { primary: { label: 'Kontakt aufnehmen', href: primary }, secondary: { label: 'Mehr sehen', href: secondary } },
  });

  test('buttons with a script URL are rendered without a link target', () => {
    const { container } = render(<Hero variant="default" content={content(SCRIPT, OBFUSCATED)} />);
    expectNoScriptUrls(container);
    expect(screen.getByText('Kontakt aufnehmen').closest('a')).not.toHaveAttribute('href');
    expect(screen.getByText('Mehr sehen').closest('a')).not.toHaveAttribute('href');
  });

  test('valid targets are kept as written: anchor, https, mailto, tel, relative', () => {
    for (const href of ['#contact', 'https://example.org/start?a=1', 'mailto:hallo@example.org', 'tel:+4930123456', '/impressum']) {
      const { unmount } = render(<Hero variant="default" content={content(href, '#portfolio')} />);
      expect(screen.getByText('Kontakt aufnehmen').closest('a')).toHaveAttribute('href', href);
      unmount();
    }
  });
});

describe('About', () => {
  const content = (href: string, src: string) => ({
    sectionTitle: 'Über uns',
    heading: 'Wir',
    badge: '10',
    paragraphs: [],
    stats: [],
    button: { label: 'Mehr erfahren', href },
    image: { src, alt: 'Team' },
  });

  test('a script URL falls back to "#" for the button and leaves the image without a source', () => {
    const { container } = render(<About variant="default" content={content(SCRIPT, DATA_HTML)} />);
    expectNoScriptUrls(container);
    expect(screen.getByText('Mehr erfahren')).toHaveAttribute('href', '#');
    expect(screen.getByAltText('Team')).not.toHaveAttribute('src');
  });

  test('valid values are kept', () => {
    render(<About variant="default" content={content('https://example.org/team', '/api/public/assets/team.jpg')} />);
    expect(screen.getByText('Mehr erfahren')).toHaveAttribute('href', 'https://example.org/team');
    expect(screen.getByAltText('Team')).toHaveAttribute('src', '/api/public/assets/team.jpg');
  });
});

describe('Contact', () => {
  const content = (socials: any[]) => ({ sectionTitle: 'Kontakt', heading: 'Hallo', subtext: '', info: {}, socials, form: {} });

  test('social links with a script URL are rendered without a link target, the others stay', () => {
    const { container } = render(
      <Contact
        variant="default"
        content={content([
          { icon: 'fab fa-facebook-f', href: SCRIPT },
          { icon: 'fab fa-twitter', href: OBFUSCATED },
          { icon: 'fab fa-instagram', href: 'https://instagram.com/creativespace' },
          { icon: 'fab fa-linkedin-in', href: 'mailto:hallo@example.org' },
        ])}
      />,
    );
    expectNoScriptUrls(container);
    const links = Array.from(container.querySelectorAll('.social-links a'));
    expect(links.map((a) => a.getAttribute('href'))).toEqual([null, null, 'https://instagram.com/creativespace', 'mailto:hallo@example.org']);
  });
});

describe('CustomSection', () => {
  test('a card image and a button with script URLs are neutralised', () => {
    const { container, rerender } = render(
      <CustomSection variant="cards" anchor="x" content={{ title: 'T', cards: [{ title: 'Karte', text: 't', image: DATA_HTML }] }} />,
    );
    expectNoScriptUrls(container);
    expect(screen.queryByAltText('Karte')).toBeNull();

    rerender(<CustomSection variant="text" anchor="x" content={{ title: 'T', text: 't', button: { label: 'Los', href: VBSCRIPT } }} />);
    expectNoScriptUrls(container);
    expect(screen.getByText('Los')).toHaveAttribute('href', '#contact');
  });

  test('valid card images and buttons are kept', () => {
    const { container, rerender } = render(
      <CustomSection variant="cards" anchor="x" content={{ title: 'T', cards: [{ title: 'Karte', text: 't', image: 'https://example.org/k.png' }] }} />,
    );
    expect(screen.getByAltText('Karte')).toHaveAttribute('src', 'https://example.org/k.png');
    rerender(<CustomSection variant="text" anchor="x" content={{ title: 'T', text: 't', button: { label: 'Los', href: 'tel:+4930123456' } }} />);
    expect(screen.getByText('Los')).toHaveAttribute('href', 'tel:+4930123456');
    expect(container.querySelector('img')).toBeNull();
  });
});

describe('Footer', () => {
  const content = (href: string) => ({
    footer: {
      brand: 'CS',
      tagline: 'Claim',
      copyright: '©',
      navLinks: [
        { label: 'Home', href: '#hero' },
        { label: 'Kontakt', href: '#contact' },
        { label: 'Böse', href },
      ],
      socials: [{ icon: 'fab fa-twitter', href }],
    },
  });

  (['minimal', 'multi-column', 'large-cta'] as const).forEach((variant) => {
    test(`${variant}: links and social links with a script URL have no target, valid ones are kept`, () => {
      mockFooterVariant = variant;
      mockContent = content(SCRIPT);
      const { container, unmount } = render(<Footer />);
      expectNoScriptUrls(container);
      expect(container.querySelector('a[href="#contact"]')).not.toBeNull();
      unmount();

      mockContent = content('https://example.org/ok');
      const ok = render(<Footer />);
      expect(ok.container.querySelector('a[href="https://example.org/ok"]')).not.toBeNull();
    });
  });
});

describe('Portfolio', () => {
  const slides = (bg: string) => [{ title: 'Projekt', subtitle: 's', bg, tag: 'Design' }];

  test('a slide background with a script scheme is not set', () => {
    const { container } = render(<Portfolio variant="default" content={{ sectionTitle: 'P', slides: slides(DATA_HTML) }} />);
    expectNoScriptUrls(container);
    expect(container.querySelector('.slide.active')?.getAttribute('style') ?? '').not.toContain('background-image');
  });

  test('a valid background is set', () => {
    const { container } = render(
      <Portfolio variant="default" content={{ sectionTitle: 'P', slides: slides('https://images.example.org/a.jpg') }} />,
    );
    expect(container.querySelector('.slide.active')?.getAttribute('style')).toContain('https://images.example.org/a.jpg');
  });
});

describe('Blog', () => {
  const posts = (image: string) => [{ title: 'Beitrag', excerpt: 'e', date: 'd', author: 'a', image }];
  const BLOG = { sectionTitle: 'B', readMoreLabel: 'Mehr' };

  test('the list renders a post image only for an allowed URL', () => {
    mockContent = { blog: { posts: posts(SCRIPT) } };   // the posts are pages of their own: the section reads them itself
    const { container, unmount } = render(<MemoryRouter><Blog variant="default" content={BLOG} /></MemoryRouter>);
    expectNoScriptUrls(container);
    expect(screen.getByText('Beitrag')).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
    unmount();

    mockContent = { blog: { posts: posts('/api/public/assets/b.jpg') } };
    render(<MemoryRouter><Blog variant="default" content={BLOG} /></MemoryRouter>);
    expect(screen.getByAltText('Beitrag')).toHaveAttribute('src', '/api/public/assets/b.jpg');
  });

  test('the post page does the same for the main and the related images', () => {
    mockContent = {
      blog: {
        posts: [
          { title: 'Eins', excerpt: 'e', date: 'd', author: 'a', image: DATA_HTML },
          { title: 'Zwei', excerpt: 'e', date: 'd', author: 'a', image: SCRIPT },
        ],
      },
    };
    const { container } = render(
      <MemoryRouter initialEntries={['/blog/eins']}>
        <Routes>
          <Route path="/blog/:slug" element={<BlogDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expectNoScriptUrls(container);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Eins');
    expect(container.querySelector('.blog-related-card')).toHaveTextContent('Zwei');
    expect(container.querySelector('img')).toBeNull();
  });
});

describe('SectionRenderer', () => {
  // The way a page renders its sections (#34b): the renderer hands the stored content to the same components, so what they
  // neutralise is neutralised here too, for every section type that carries a URL.
  test('hostile stored values are inert in every section type that has one', () => {
    mockContent = { blog: { posts: [{ title: 'Beitrag', excerpt: 'e', date: 'd', author: 'a', image: SCRIPT }] } };
    const { container } = render(
      <MemoryRouter>
        <SectionRenderer
          type="hero"
          variant="default"
          content={{ title: 'T', subtitle: 'S', buttons: { primary: { label: 'Kontakt aufnehmen', href: SCRIPT }, secondary: { label: 'Mehr sehen', href: OBFUSCATED } } }}
        />
        <SectionRenderer
          type="about"
          variant="default"
          content={{ sectionTitle: 'Ueber uns', heading: 'H', button: { label: 'Weiter', href: VBSCRIPT }, image: { src: DATA_HTML, alt: 'Team' } }}
        />
        <SectionRenderer type="portfolio" variant="default" content={{ sectionTitle: 'P', slides: [{ title: 'x', subtitle: 's', bg: DATA_HTML, tag: 't' }] }} />
        <SectionRenderer type="blog" variant="default" content={{ sectionTitle: 'B', readMoreLabel: 'Mehr lesen' }} />
        <SectionRenderer type="contact" variant="default" content={{ sectionTitle: 'K', socials: [{ icon: 'fab fa-twitter', href: SCRIPT }] }} />
        <SectionRenderer type="custom" variant="cards" content={{ title: 'C', cards: [{ title: 'Karte', text: 't', image: DATA_HTML }] }} />
        <SectionRenderer type="custom" variant="text" content={{ title: 'C', text: 't', button: { label: 'Los', href: VBSCRIPT } }} />
        <SectionRenderer type="blog-post" variant="default" content={{ title: 'Eins', image: SCRIPT }} />
      </MemoryRouter>,
    );

    expectNoScriptUrls(container);
    // the sections did render, so the check above is not vacuous
    expect(screen.getByText('Kontakt aufnehmen').closest('a')).not.toHaveAttribute('href');
    expect(screen.getByText('Mehr sehen').closest('a')).not.toHaveAttribute('href');
    expect(screen.getByText('Weiter')).toHaveAttribute('href', '#');
    expect(screen.getByAltText('Team')).not.toHaveAttribute('src');
    expect(screen.queryByAltText('Karte')).toBeNull();
    expect(screen.getByText('Los')).toHaveAttribute('href', '#contact');
  });
});

describe('ResponsiveImage', () => {
  test.each([SCRIPT, OBFUSCATED, DATA_HTML, 'data:image/svg+xml,<svg onload=alert(1)/>', 'blob:https://example.org/x'])(
    'drops the source %j',
    (src) => {
      render(<ResponsiveImage src={src} alt="Bild" aspectRatio="1 / 1" />);
      expect(screen.getByAltText('Bild')).not.toHaveAttribute('src');
    },
  );

  test.each(['/api/public/assets/a.png', 'https://images.example.org/a.png?w=800&q=80', 'http://example.org/a.png'])('keeps %j', (src) => {
    render(<ResponsiveImage src={src} alt="Bild" aspectRatio="1 / 1" />);
    expect(screen.getByAltText('Bild')).toHaveAttribute('src', src);
  });
});
