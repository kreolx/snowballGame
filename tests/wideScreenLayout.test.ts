import { describe, expect, it } from 'vitest';

// В проекте нет @types/node, поэтому типы импорта подавляются; в runtime-окружении
// Vitest (node) модуль node:fs доступен.
// @ts-expect-error -- отсутствуют @types/node
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/ui/duel.css', import.meta.url), 'utf8') as string;

interface ParsedRule {
  selectors: string[];
  media: string | null;
  declarations: Map<string, string>;
}

// Минимальный разбор CSS: блоки `{...}`, at-rules с телом пропускаются, кроме @media.
// Не полноценный парсер — только то, что нужно для проверки этого контракта.
function parseCss(source: string): ParsedRule[] {
  const rules: ParsedRule[] = [];
  const stripped = source.replace(/\/\*[\s\S]*?\*\//g, '');

  function findClosingBrace(bodyStart: number): number {
    let depth = 1;
    let i = bodyStart;
    while (i < stripped.length && depth > 0) {
      const char = stripped.charAt(i);
      if (char === '{') depth += 1;
      else if (char === '}') depth -= 1;
      i += 1;
    }
    return i - 1;
  }

  function parseDeclarations(body: string): Map<string, string> {
    const declarations = new Map<string, string>();
    for (const entry of body.split(';')) {
      const colon = entry.indexOf(':');
      if (colon === -1) continue;
      const property = entry.slice(0, colon).trim().toLowerCase();
      const value = entry
        .slice(colon + 1)
        .trim()
        .replace(/\s+/g, ' ')
        .replace(/, /g, ',')
        .toLowerCase();
      if (property && value) declarations.set(property, value);
    }
    return declarations;
  }

  function readChild(prelude: string, media: string | null, bodyStart: number): number {
    if (prelude.startsWith('@media')) {
      return parseContent(prelude.slice('@media'.length).trim(), bodyStart);
    }
    if (prelude.startsWith('@')) {
      return findClosingBrace(bodyStart) + 1; // @keyframes и прочие at-rules без селекторов
    }
    const bodyEnd = findClosingBrace(bodyStart);
    const selectors = prelude
      .split(',')
      .map((selector) => selector.trim())
      .filter(Boolean);
    rules.push({ media, selectors, declarations: parseDeclarations(stripped.slice(bodyStart, bodyEnd)) });
    return bodyEnd + 1;
  }

  function parseContent(media: string | null, start: number): number {
    let i = start;
    let preludeStart = start;
    while (i < stripped.length) {
      const char = stripped.charAt(i);
      if (char === '{') {
        const prelude = stripped.slice(preludeStart, i).trim();
        i = prelude
          ? readChild(prelude, media, i + 1)
          : findClosingBrace(i + 1) + 1;
        preludeStart = i;
      } else if (char === '}') {
        return i + 1;
      } else {
        i += 1;
      }
    }
    return i;
  }

  parseContent(null, 0);
  return rules;
}

const parsedRules = parseCss(css);

const SCREEN_SELECTORS = ['.mission-screen', '.upgrade-screen'] as const;
const PANEL_SELECTORS = ['.mission-screen__panel', '.upgrade-screen__panel'] as const;
const PATH_SCROLL_SELECTOR = '.mission-screen__path-scroll';

// Точное совпадение media-feature: пробелы внутри скобок допустимы,
// другие значения (6000px, 600.5px, 60px) не подходят.
const DESKTOP_FEATURE = '(min-width:600px)';

function isDesktopMedia(media: string | null): boolean {
  if (media === null) return false;
  const features = media.toLowerCase().match(/\([^()]*\)/g) ?? [];
  return features.some((feature) => feature.replace(/\s+/g, '') === DESKTOP_FEATURE);
}

// Развёртывание padding shorthand внутри одного правила, в порядке следования
// объявлений: поздний longhand побеждает ранний shorthand и наоборот, как в каскаде.
function expandPadding(declarations: Map<string, string>): Map<string, string> {
  const expanded = new Map<string, string>();
  for (const [property, value] of declarations) {
    if (property !== 'padding') {
      expanded.set(property, value);
      continue;
    }
    const parts = value.split(' ');
    const top = parts[0];
    if (top === undefined) continue;
    const right = parts[1] ?? top;
    const bottom = parts[2] ?? top;
    const left = parts[3] ?? right;
    expanded.set('padding-top', top);
    expanded.set('padding-right', right);
    expanded.set('padding-bottom', bottom);
    expanded.set('padding-left', left);
  }
  return expanded;
}

// Фиктивный каскад: правила применяются в порядке файла, последнее объявление
// свойства выигрывает. Селекторы контракта имеют одинаковую специфичность.
function effectiveDeclarations(selector: string, includeDesktopMedia: boolean): Map<string, string> {
  const merged = new Map<string, string>();
  for (const rule of parsedRules) {
    if (!rule.selectors.includes(selector)) continue;
    if (rule.media !== null && !(includeDesktopMedia && isDesktopMedia(rule.media))) continue;
    for (const [property, value] of expandPadding(rule.declarations)) {
      merged.set(property, value);
    }
  }
  return merged;
}

function isZero(value: string | undefined): boolean {
  return value === '0' || value === '0px';
}

function keepsBottomGutter(value: string | undefined): boolean {
  return value === '16px' || (value !== undefined && value.startsWith('max(16px,'));
}

describe('wide screen layout (min-width: 600px) в src/ui/duel.css', () => {
  describe('desktop-оверрайды', () => {
    it('существуют правила внутри @media (min-width: 600px) для экранов и панелей', () => {
      for (const selector of [...SCREEN_SELECTORS, ...PANEL_SELECTORS]) {
        const covered = parsedRules.some(
          (rule) => isDesktopMedia(rule.media) && rule.selectors.includes(selector),
        );
        expect(covered, `ожидается правило в @media (min-width: 600px) для ${selector}`).toBe(true);
      }
    });

    it.each(SCREEN_SELECTORS)('%s: убирает боковые и нижний gutters, сохраняет верхние 64px', (selector) => {
      const declarations = effectiveDeclarations(selector, true);
      expect(declarations.get('padding-top'), 'верхние 64px под audio/nav сохраняются').toBe('64px');
      expect(isZero(declarations.get('padding-right')), 'правый gutter должен быть убран').toBe(true);
      expect(isZero(declarations.get('padding-bottom')), 'нижний gutter должен быть убран').toBe(true);
      expect(isZero(declarations.get('padding-left')), 'левый gutter должен быть убран').toBe(true);
    });

    it.each(PANEL_SELECTORS)('%s: панель занимает всю доступную ширину и высоту', (selector) => {
      const panels = effectiveDeclarations(selector, true);
      expect(panels.get('width'), 'панель должна занимать всю ширину').toBe('100%');

      const screens = effectiveDeclarations(selector.replace('__panel', ''), true);
      const fillsHeight =
        panels.get('height') === '100%' ||
        panels.get('align-self') === 'stretch' ||
        screens.get('align-items') === 'stretch';
      expect(fillsHeight, 'панель должна занимать всю высоту').toBe(true);
    });

    it.each(PANEL_SELECTORS)('%s: убирает рамку, скругление и тень', (selector) => {
      const declarations = effectiveDeclarations(selector, true);
      const border = declarations.get('border');
      expect(
        border === 'none' || border === '0' || border === '0px',
        `border должен быть сброшен, найдено: ${String(border)}`,
      ).toBe(true);
      const radius = declarations.get('border-radius');
      expect(
        radius === '0' || radius === '0px',
        `border-radius должен быть 0, найдено: ${String(radius)}`,
      ).toBe(true);
      expect(declarations.get('box-shadow'), 'box-shadow должен быть none').toBe('none');
    });

    it('.mission-screen__path-scroll: тропа остаётся 400px и центрирована внутри full-size панели', () => {
      const declarations = effectiveDeclarations(PATH_SCROLL_SELECTOR, true);
      expect(
        declarations.get('width'),
        'тропа не должна масштабироваться на всю ширину desktop-панели',
      ).toBe('min(100%,400px)');
      expect(declarations.get('align-self'), 'тропа должна центрироваться внутри панели').toBe('center');
    });
  });

  describe('базовые mobile-правила (вне @media) сохраняются', () => {
    it.each(SCREEN_SELECTORS)('%s: верх 64px и боковые/нижние gutters 16px', (selector) => {
      const declarations = effectiveDeclarations(selector, false);
      expect(declarations.get('padding-top'), 'верхние 64px под audio/nav').toBe('64px');
      expect(declarations.get('padding-right'), 'правый gutter 16px').toBe('16px');
      expect(keepsBottomGutter(declarations.get('padding-bottom')), 'нижний gutter не меньше 16px').toBe(true);
      expect(declarations.get('padding-left'), 'левый gutter 16px').toBe('16px');
    });

    it.each(PANEL_SELECTORS)('%s: max width 400px, рамка, скругление и тень', (selector) => {
      const declarations = effectiveDeclarations(selector, false);
      expect(declarations.get('width'), 'мобильная панель ограничена 400px').toBe('min(100%,400px)');
      expect(declarations.get('border')).toMatch(/^2px solid\b/);
      expect(declarations.get('border-radius')).toBe('18px');
      expect(declarations.get('box-shadow')).toBeTruthy();
      expect(declarations.get('box-shadow')).not.toBe('none');
    });
  });
});
