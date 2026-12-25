import type React from 'react';

/** A held Enter repeats, and on a button every repeat is a click: it would act again and again for as long as the key is down. */
export function ignoreHeldEnter(event: React.KeyboardEvent) {
  if (event.key === 'Enter' && event.repeat) event.preventDefault();
}
