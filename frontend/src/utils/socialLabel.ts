// Social links are icon-only, so they need an accessible name. The entries are admin-editable JSON
// ({ icon: 'fab fa-linkedin-in', href }), so an optional `label` wins and otherwise the name comes from
// the Font Awesome brand class.
const FA_MODIFIER = /^fa-(brands|solid|regular|light|thin|duotone|fw|lg|xs|sm|\d+x|spin|pulse)$/;
const BRAND_CASING: Record<string, string> = {
  linkedin: 'LinkedIn',
  youtube: 'YouTube',
  github: 'GitHub',
  tiktok: 'TikTok',
  whatsapp: 'WhatsApp',
  xing: 'XING',
  'x-twitter': 'X',
};

export type SocialLabelKind = 'custom' | 'brand' | 'generic';
export type SocialLabelResult = { label: string; kind: SocialLabelKind };

// Returns the accessible label and its provenance:
//   custom  — explicit label field (content provenance, caller determines lang)
//   brand   — name derived from the Font Awesome class (language-neutral, no lang mark)
//   generic — the string "Social Media" (always lang="en")
export function socialLabel(social: { icon?: string; label?: string }): SocialLabelResult {
  if (social.label?.trim()) return { label: social.label.trim(), kind: 'custom' };
  const brand = (social.icon ?? '')
    .split(/\s+/)
    .find((cls) => cls.startsWith('fa-') && !FA_MODIFIER.test(cls))
    ?.slice(3)
    .replace(/-(f|in)$/, ''); // fa-facebook-f, fa-linkedin-in
  if (!brand) return { label: 'Social Media', kind: 'generic' };
  const label = BRAND_CASING[brand] ?? brand.charAt(0).toUpperCase() + brand.slice(1).replace(/-/g, ' ');
  return { label, kind: 'brand' };
}
