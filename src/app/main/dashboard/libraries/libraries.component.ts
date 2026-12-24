import { Component, OnInit, signal } from '@angular/core';

interface Stat {
  /** Shields.io badge path, read as JSON (https://img.shields.io/<path>.json), or `pepy.tech/<package>/month`, read from pepy.tech's badge */
  badge: string;
  href: string;
  label: string;
}

interface Library {
  name: string;
  language: string;
  isNew: boolean;
  version: Stat;
  downloads: Stat;
  stars: Stat;
  links: { label: string; href: string }[];
}

const LIBRARIES: Library[] = [
  {
    name: 'python-hdwallet',
    language: 'Python',
    isNew: false,
    version: { badge: 'pypi/v/hdwallet', href: 'https://pypi.org/project/hdwallet/', label: 'Version on PyPI' },
    downloads: { badge: 'pepy.tech/hdwallet/month', href: 'https://pepy.tech/projects/hdwallet', label: 'Downloads per month on PyPI' },
    stars: { badge: 'github/stars/hdwallet-io/python-hdwallet', href: 'https://github.com/hdwallet-io/python-hdwallet/stargazers', label: 'Stars on GitHub' },
    links: [
      { label: 'PyPI', href: 'https://pypi.org/project/hdwallet/' },
      { label: 'GitHub', href: 'https://github.com/hdwallet-io/python-hdwallet' },
      { label: 'Docs', href: 'https://hdwallet.readthedocs.io' }
    ]
  },
  {
    name: 'hdwallet.js',
    language: 'TypeScript',
    isNew: true,
    version: { badge: 'npm/v/@hdwallet/core', href: 'https://www.npmjs.com/package/@hdwallet/core', label: 'Version on npm' },
    downloads: { badge: 'npm/dm/@hdwallet/core', href: 'https://npm-stat.com/charts.html?package=@hdwallet/core', label: 'Downloads per month on npm' },
    stars: { badge: 'github/stars/hdwallet-io/hdwallet.js', href: 'https://github.com/hdwallet-io/hdwallet.js/stargazers', label: 'Stars on GitHub' },
    links: [
      { label: 'NPM', href: 'https://www.npmjs.com/package/@hdwallet/core' },
      { label: 'GitHub', href: 'https://github.com/hdwallet-io/hdwallet.js' },
      { label: 'Docs', href: 'https://hdwallet.readthedocs.io/projects/typescript' }
    ]
  }
];

const CACHE_KEY: string = 'library-stats';

/**
 * The library cards in the footer: version, downloads per month (PyPI from pepy.tech, npm) and GitHub stars of python-hdwallet and
 * hdwallet.js. The numbers are live, read from Shields.io and pepy.tech once per visit and kept for the session;
 * a number that cannot be loaded shows "—" and the links still work.
 */
@Component({
  selector: 'app-libraries',
  templateUrl: './libraries.html',
  styleUrl: './libraries.css'
})
export class LibrariesComponent implements OnInit {

  readonly libraries: Library[] = LIBRARIES;
  /** Badge path → value shown on its chip. */
  readonly values = signal<Record<string, string>>(LibrariesComponent.readCache());

  ngOnInit(): void {
    const badges = LIBRARIES.flatMap((library: Library) => [library.version.badge, library.downloads.badge, library.stars.badge]);
    const missing = badges.filter((badge: string) => !this.values()[badge]);
    if (missing.length) void this.load(missing);
  }

  valueOf(stat: Stat): string {
    return this.values()[stat.badge] ?? '—';
  }

  private async load(badges: string[]): Promise<void> {
    const results = await Promise.all(badges.map(async (badge: string): Promise<[string, string | null]> => {
      try {
        return [badge, LibrariesComponent.tidy(await LibrariesComponent.fetchValue(badge) ?? '')];
      } catch {
        return [badge, null];
      }
    }));
    const values = { ...this.values() };
    for (const [badge, value] of results) {
      if (value) values[badge] = value;
    }
    this.values.set(values);
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify(values));
    } catch { /* storage may be blocked; the numbers then load again next visit */ }
  }

  /** pepy.tech has no JSON without an API key, so its badge is read from the SVG: the last text is the number, e.g. "139k". */
  private static async fetchValue(badge: string): Promise<string | null> {
    const pepy = badge.match(/^pepy\.tech\/(.+)\/month$/);
    if (pepy) {
      const response = await fetch(`https://static.pepy.tech/badge/${pepy[1]}/month`);
      if (!response.ok) return null;
      const texts = [...(await response.text()).matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((match) => match[1]);
      return texts.length ? `${texts[texts.length - 1]}/month` : null;
    }
    const response = await fetch(`https://img.shields.io/${badge}.json`);
    if (!response.ok) return null;
    const { value } = await response.json();
    return String(value ?? '');
  }

  /** "v3.7.1" → "3.7.1", "138k/month" → "138k/mo"; Shields says "invalid" or "inaccessible" when it has no number. */
  private static tidy(value: string): string | null {
    if (!value || /invalid|inaccessible|not found|error|rate limited|unavailable/i.test(value)) return null;
    return value.replace(/^v(?=\d)/, '').replace(/\/month$/, '/mo');
  }

  private static readCache(): Record<string, string> {
    try {
      return JSON.parse(sessionStorage.getItem(CACHE_KEY) ?? '{}') ?? {};
    } catch {
      return {};
    }
  }
}
