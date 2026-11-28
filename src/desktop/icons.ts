/** Original inline SVG icons for the underwater desktop. */

const stroke = 'currentColor'

function wrap(body: string, label: string): string {
  return `<svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" focusable="false"><title>${label}</title>${body}</svg>`
}

export const icons = {
  home: wrap(
    `<circle cx="16" cy="16" r="11" fill="none" stroke="${stroke}" stroke-width="1.5"/><path d="M16 9v8M12 14l4 4 4-4" fill="none" stroke="${stroke}" stroke-width="1.5" stroke-linecap="round"/>`,
    'Home',
  ),
  about: wrap(
    `<rect x="8" y="5" width="16" height="22" rx="2" fill="none" stroke="${stroke}" stroke-width="1.5"/><path d="M11 11h10M11 15h10M11 19h7" stroke="${stroke}" stroke-width="1.4" stroke-linecap="round"/>`,
    'About',
  ),
  career: wrap(
    `<path d="M8 14h16v11H8z" fill="none" stroke="${stroke}" stroke-width="1.5"/><path d="M12 14V11a4 4 0 0 1 8 0v3" fill="none" stroke="${stroke}" stroke-width="1.5"/><path d="M8 19h16" stroke="${stroke}" stroke-width="1.3"/>`,
    'Career',
  ),
  skills: wrap(
    `<circle cx="16" cy="16" r="4" fill="none" stroke="${stroke}" stroke-width="1.5"/><path d="M16 6v3M16 23v3M6 16h3M23 16h3M8.5 8.5l2.1 2.1M21.4 21.4l2.1 2.1M8.5 23.5l2.1-2.1M21.4 10.6l2.1-2.1" stroke="${stroke}" stroke-width="1.4" stroke-linecap="round"/>`,
    'Skills',
  ),
  projects: wrap(
    `<path d="M6 12h8l2 2h10v10a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V12z" fill="none" stroke="${stroke}" stroke-width="1.5"/><path d="M6 12V9a2 2 0 0 1 2-2h5l2 2" fill="none" stroke="${stroke}" stroke-width="1.5"/>`,
    'Projects',
  ),
  education: wrap(
    `<path d="M4 13l12-6 12 6-12 6L4 13z" fill="none" stroke="${stroke}" stroke-width="1.5"/><path d="M8 15v5c2 2 6 3 8 3s6-1 8-3v-5" fill="none" stroke="${stroke}" stroke-width="1.4"/><path d="M28 13v8" stroke="${stroke}" stroke-width="1.4" stroke-linecap="round"/>`,
    'Education',
  ),
  contact: wrap(
    `<rect x="5" y="9" width="22" height="14" rx="2" fill="none" stroke="${stroke}" stroke-width="1.5"/><path d="M5 11l11 7 11-7" fill="none" stroke="${stroke}" stroke-width="1.4"/>`,
    'Contact',
  ),
  cv: wrap(
    `<rect x="7" y="4" width="18" height="24" rx="2" fill="none" stroke="${stroke}" stroke-width="1.5"/><path d="M11 10h10M11 14h10M11 18h6" stroke="${stroke}" stroke-width="1.4" stroke-linecap="round"/><circle cx="20" cy="22" r="2.2" fill="none" stroke="${stroke}" stroke-width="1.3"/>`,
    'CV',
  ),
  search: wrap(
    `<circle cx="14" cy="14" r="6" fill="none" stroke="${stroke}" stroke-width="1.5"/><path d="M19 19l5 5" stroke="${stroke}" stroke-width="1.5" stroke-linecap="round"/>`,
    'Search',
  ),
  windows: wrap(
    `<rect x="6" y="10" width="14" height="12" rx="1.5" fill="none" stroke="${stroke}" stroke-width="1.4"/><rect x="12" y="6" width="14" height="12" rx="1.5" fill="none" stroke="${stroke}" stroke-width="1.4"/>`,
    'Open windows',
  ),
  welcome: wrap(
    `<circle cx="16" cy="16" r="10" fill="none" stroke="${stroke}" stroke-width="1.5"/><path d="M11 16c1.5 3 8.5 3 10 0" fill="none" stroke="${stroke}" stroke-width="1.4" stroke-linecap="round"/><circle cx="12.5" cy="13" r="1.2" fill="${stroke}"/><circle cx="19.5" cy="13" r="1.2" fill="${stroke}"/>`,
    'Welcome',
  ),
  file: wrap(
    `<path d="M10 5h8l6 6v14a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" fill="none" stroke="${stroke}" stroke-width="1.5"/><path d="M18 5v6h6" fill="none" stroke="${stroke}" stroke-width="1.4"/>`,
    'File',
  ),
  shortcuts: wrap(
    `<rect x="6" y="8" width="20" height="16" rx="2" fill="none" stroke="${stroke}" stroke-width="1.5"/><path d="M10 14h4M10 18h8M18 12h4v4" stroke="${stroke}" stroke-width="1.3" stroke-linecap="round"/>`,
    'Shortcuts',
  ),
} as const

export type IconName = keyof typeof icons
