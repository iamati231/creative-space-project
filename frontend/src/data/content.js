const content = {

  // ─── HEADER ───────────────────────────────────────
  header: {
    brand: 'CreativeSpace',
    navLinks: [
      { label: 'Home',       href: '#hero' },
      { label: 'Über uns',   href: '#about' },
      { label: 'Leistungen', href: '#services' },
      { label: 'Portfolio',  href: '#portfolio' },
      { label: 'Blog',       href: '#blog' },
      { label: 'Kontakt',    href: '#contact' },
    ],
  },

  // ─── HERO ─────────────────────────────────────────
  hero: {
    title: 'Wir gestalten digitale Erlebnisse, die begeistern',
    subtitle: 'Innovative Webdesigns und kreative Lösungen für Ihr Unternehmen. Mit Leidenschaft für das Detail schaffen wir einzigartige digitale Präsenzen.',
    buttons: {
      primary:   { label: 'Kontakt aufnehmen', href: '#contact' },
      secondary: { label: 'Portfolio entdecken', href: '#portfolio' },
    },
  },

  // ─── ABOUT ────────────────────────────────────────
  about: {
    sectionTitle: 'Über uns',
    heading: 'Kreativität trifft Technologie',
    paragraphs: [
      'Unser kreatives Team besteht aus leidenschaftlichen Designern und Entwicklern, die sich auf außergewöhnliche digitale Erlebnisse spezialisiert haben. Wir glauben an die perfekte Balance zwischen Ästhetik und Funktionalität.',
      'Seit unserer Gründung arbeiten wir mit Unternehmen aller Größen und Branchen zusammen. Unsere Philosophie: komplexe Ideen in benutzerfreundliche Designs verwandeln.',
    ],
    stats: [
      { value: '150+', label: 'Projekte' },
      { value: '50+',  label: 'Kunden' },
      { value: '8+',   label: 'Jahre' },
    ],
    badge: '⭐ Top Rated Agency',
    button: { label: 'Mehr erfahren', href: '#contact' },
    image: {
    src: 'https://images.unsplash.com/photo-1522071820081-009f0129c71c?ixlib=rb-4.0.3&auto=format&fit=crop&w=800&q=80',
    alt: 'Team bei der Arbeit',
  },
  },

  // ─── SERVICES ─────────────────────────────────────
  services: {
    sectionTitle: 'Unsere Leistungen',
    items: [
      {
        icon: 'fas fa-desktop',
        title: 'Webdesign',
        text: 'Moderne, responsive Websites für alle Geräte mit optimaler User Experience.',
        delay: 100,
      },
      {
        icon: 'fas fa-code',
        title: 'Entwicklung',
        text: 'Maßgeschneiderte Lösungen von Landing Pages bis komplexen Webplattformen.',
        delay: 200,
      },
      {
        icon: 'fas fa-chart-line',
        title: 'SEO & Marketing',
        text: 'Mehr Sichtbarkeit durch professionelle Suchmaschinenoptimierung.',
        delay: 300,
      },
    ],
  },

  // ─── PORTFOLIO ────────────────────────────────────
  portfolio: {
    sectionTitle: 'Unser Portfolio',
    slides: [
      {
        bg: 'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?ixlib=rb-4.0.3&auto=format&fit=crop&w=1000&q=80',
        title: 'Website-Relaunch',
        subtitle: 'Responsive Design mit Shop-Integration',
        tag: 'E-Commerce',
      },
      {
        bg: 'https://images.unsplash.com/photo-1461749280684-dccba630e2f6?ixlib=rb-4.0.3&auto=format&fit=crop&w=1000&q=80',
        title: 'Tech-Branding',
        subtitle: 'Logo + Corporate Design + Website',
        tag: 'Branding',
      },
      {
        bg: 'https://images.unsplash.com/photo-1517433456452-f9633a875f6f?ixlib=rb-4.0.3&auto=format&fit=crop&w=1000&q=80',
        title: 'App-Entwicklung',
        subtitle: 'Dashboard + Analyse-Funktionen',
        tag: 'Development',
      },
      {
        bg: 'https://images.unsplash.com/photo-1522071820081-009f0129c71c?ixlib=rb-4.0.3&auto=format&fit=crop&w=1000&q=80',
        title: 'Webportal',
        subtitle: 'LMS mit Forum + Kursmanagement',
        tag: 'Webportal',
      },
    ],
  },

  // ─── BLOG ─────────────────────────────────────────
  blog: {
    sectionTitle: 'Blog & News',
    readMoreLabel: 'Weiterlesen →',
    posts: [
      {
        image: 'https://images.unsplash.com/photo-1497366811353-6870744d04b2?auto=format&fit=crop&w=600&q=80',
        date: '06.03.2026',
        author: 'Anna Schmidt',
        title: 'Webdesign-Trends 2026',
        excerpt: 'Die Zukunft des Webdesigns mit KI-gestützten Tools und 3D-Elementen.',
      },
      {
        image: 'https://images.unsplash.com/photo-1551434678-e076c223a692?auto=format&fit=crop&w=600&q=80',
        date: '05.03.2026',
        author: 'Max Müller',
        title: 'User Experience ist König',
        excerpt: 'Warum UX wichtiger ist als je zuvor und wie du sie verbesserst.',
      },
      {
        image: 'https://images.unsplash.com/photo-1432888622747-4eb9a8efeb07?auto=format&fit=crop&w=600&q=80',
        date: '04.03.2026',
        author: 'Lisa Wagner',
        title: 'SEO 2026 Strategien',
        excerpt: 'Neue Algorithmen und die wichtigsten Ranking-Faktoren im Überblick.',
      },
      {
        image: 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=600&q=80',
        date: '03.03.2026',
        author: 'Tom Fischer',
        title: 'Mobile First Design',
        excerpt: 'Über 70% des Traffics kommt von Smartphones – bist du bereit?',
      },
    ],
  },

  // ─── CONTACT ──────────────────────────────────────
  contact: {
    sectionTitle: 'Kontakt',
    heading: 'Lassen Sie uns zusammenarbeiten',
    subtext: 'Haben Sie ein Projekt? Kontaktieren Sie uns!',
    info: {
      address: 'Berlin, Deutschland',
      phone: '+49 30 12345678',
      email: 'hello@creativespace.de',
    },
    socials: [
      { icon: 'fab fa-facebook-f', href: '#' },
      { icon: 'fab fa-twitter',    href: '#' },
      { icon: 'fab fa-instagram',  href: '#' },
      { icon: 'fab fa-linkedin-in',href: '#' },
    ],
    form: {
      namePlaceholder: 'Name *',
      emailPlaceholder: 'E-Mail *',
      subjectPlaceholder: 'Betreff (optional)',
      messagePlaceholder: 'Nachricht *',
      dropzoneText: 'Dateien hierher ziehen oder klicken',
      dropzoneDragging: 'Dateien hier ablegen!',
      dropzoneHint: 'Erlaubt: {{types}} • max. {{maxSizeMb}}MB • bis zu {{maxFiles}} Dateien',
      uploadLabel: 'Dokumente anhängen (optional)',
      submitLabel: 'Nachricht senden',
      sendingLabel: 'Sendet...',
      successMsg: '✅ Nachricht erfolgreich gesendet!',
    },
  },

  // ─── FOOTER ───────────────────────────────────────
  footer: {
    brand: 'CreativeSpace',
    tagline: 'Kreativität trifft Innovation.',
    navLinks: [
      { label: 'Home',       href: '#hero' },
      { label: 'Über uns',   href: '#about' },
      { label: 'Leistungen', href: '#services' },
      { label: 'Portfolio',  href: '#portfolio' },
      { label: 'Blog',       href: '#blog' },
      { label: 'Kontakt',    href: '#contact' },
    ],
    socials: [
      { icon: 'fab fa-facebook-f',  href: '#' },
      { icon: 'fab fa-twitter',     href: '#' },
      { icon: 'fab fa-instagram',   href: '#' },
      { icon: 'fab fa-linkedin-in', href: '#' },
    ],
    copyright: `© ${new Date().getFullYear()} CreativeSpace. Alle Rechte vorbehalten.`,
  },
  customSections: [],
};

export default content;
