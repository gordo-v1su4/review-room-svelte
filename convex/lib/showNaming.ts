export function allocateShowAbbreviation(title: string, used: ReadonlySet<string>) {
  const preferred = (title.normalize('NFKD').replace(/[^a-z]/gi, '').toUpperCase() + 'XXX').slice(0, 3);
  if (!used.has(preferred)) return preferred;
  for (let i = 0; i < 26 ** 3; i++) {
    const candidate = String.fromCharCode(65 + Math.floor(i / 676), 65 + Math.floor(i / 26) % 26, 65 + i % 26);
    if (!used.has(candidate)) return candidate;
  }
  throw new Error('Show abbreviations exhausted');
}

export function wholeWorkContext(ancestors: Iterable<{ title: string; showId?: unknown }>) {
  for (const ancestor of ancestors) {
    if (/^(?:TR\d{3}|EP\d{3}|S\d)(?:\b|_)/.test(ancestor.title)) return ancestor.title;
    if (ancestor.showId) break;
  }
  return '';
}

export function proposeDeliverableCodes(abbreviation: string, used: ReadonlySet<string>, kind: 'trailer' | 'episode', count: number, context = '') {
  const trailer = context.match(/^TR(\d{3})(?:\b|_)/)?.[1] ?? '100';
  const episode = context.match(/^EP(\d)(\d{2})(?:\b|_)/);
  const season = episode?.[1] ?? context.match(/^S(\d)(?:\b|_)/)?.[1] ?? '1';
  const start = kind === 'episode' && episode ? Math.max(1, Number(episode[2])) : 1;
  const codes: string[] = [];
  for (let n = start; codes.length < count && n <= 99; n++) {
    const code = kind === 'trailer' ? `${abbreviation}_TR${trailer}_TRL${String(n).padStart(2, '0')}` : `${abbreviation}_EP${season}${String(n).padStart(2, '0')}_EPC`;
    if (!used.has(code)) codes.push(code);
  }
  if (codes.length !== count) throw new Error('No unused numbers in this context; edit the production context');
  return codes;
}
