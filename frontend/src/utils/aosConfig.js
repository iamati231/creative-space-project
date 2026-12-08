export function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

// AOS config, with animations fully suppressed when the user prefers reduced motion.
export function getAosConfig() {
  if (prefersReducedMotion()) {
    return { duration: 0, once: true };
  }

  return {
    duration: 800,
    offset: 100,
    once: true,
    easing: 'ease-out-cubic',
  };
}
