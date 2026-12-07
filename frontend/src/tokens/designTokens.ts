export const typeTokens = {
  '--type-h1':    'clamp(2rem,    1.571rem + 2.143vw, 3.5rem)',
  '--type-h2':    'clamp(1.5rem,  1.214rem + 1.429vw, 2.5rem)',
  '--type-h3':    'clamp(1.3rem,  1.1rem   + 1vw,     2rem)',
  '--type-h4':    'clamp(1.1rem,  0.986rem + 0.571vw, 1.5rem)',
  '--type-h5':    'clamp(1rem,    0.929rem + 0.357vw, 1.25rem)',
  '--type-h6':    'clamp(0.9rem,  0.871rem + 0.143vw, 1rem)',
  '--type-body':  'clamp(1rem,    0.964rem + 0.179vw, 1.125rem)',
  '--type-small': 'clamp(0.75rem, 0.736rem + 0.107vw, 0.8125rem)',
  '--type-label': 'clamp(0.75rem, 0.714rem + 0.179vw, 0.875rem)',
} as const;

export const spaceTokens = {
  '--space-1':  '0.25rem',
  '--space-2':  '0.5rem',
  '--space-3':  '0.75rem',
  '--space-4':  '1rem',
  '--space-5':  '1.25rem',
  '--space-6':  '1.5rem',
  '--space-7':  '1.75rem',
  '--space-8':  '2rem',
  '--space-9':  '2.25rem',
  '--space-10': '2.5rem',
  '--space-11': '2.75rem',
  '--space-12': '3rem',
  '--space-14': '3.5rem',
  '--space-16': '4rem',
} as const;

export type TypeTokenName = keyof typeof typeTokens;
export type SpaceTokenName = keyof typeof spaceTokens;
