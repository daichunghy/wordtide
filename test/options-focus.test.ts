// @ts-expect-error the extension tsconfig has no Node types; vitest runs this file in Node
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

const data = new Map<string, unknown>();
const listeners: ((changes: Record<string, { newValue?: unknown }>, area: string) => void)[] = [];
vi.mock('wxt/browser', () => ({
  browser: {
    storage: {
      local: {
        get: async (key: string) => (data.has(key) ? { [key]: data.get(key) } : {}),
        set: async (items: Record<string, unknown>) => {
          const changes: Record<string, { newValue?: unknown }> = {};
          for (const [k, v] of Object.entries(items)) {
            data.set(k, v);
            changes[k] = { newValue: v };
          }
          for (const fn of listeners) fn(changes, 'local');
        },
        remove: async (key: string) => {
          data.delete(key);
          for (const fn of listeners) fn({ [key]: {} }, 'local');
        },
      },
      sync: {
        get: async () => ({}),
        set: async () => undefined,
        remove: async () => undefined,
        getBytesInUse: async () => 0,
      },
      onChanged: {
        addListener: (fn: (changes: Record<string, { newValue?: unknown }>, area: string) => void) => {
          listeners.push(fn);
        },
      },
    },
    runtime: { getManifest: () => ({ version: '0.0.0' }) },
  },
}));

const optionsHtml = readFileSync('src/entrypoints/options/index.html', 'utf8') as string;
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

async function flush() {
  for (let i = 0; i < 6; i++) await tick();
}

async function openOptions(settings: Record<string, unknown>, progress: Record<string, string> = {}) {
  data.clear();
  listeners.length = 0;
  data.set('settings', settings);
  data.set('progress:en-es', progress);
  vi.resetModules();
  document.body.innerHTML = new DOMParser()
    .parseFromString(optionsHtml, 'text/html')
    .body.innerHTML.replace(/<script[\s\S]*?<\/script>/g, '');
  await import('../src/entrypoints/options/main');
  await flush();
}

const rowLabels = (listId: string) =>
  [...document.querySelectorAll(`#${listId} li`)].map(
    (li) => (li.querySelector('strong') ?? li.querySelector('span'))?.textContent,
  );

const rowButton = (listId: string, index: number) =>
  document.querySelectorAll<HTMLButtonElement>(`#${listId} li button`)[index]!;

describe('settings page focus when removing a site or word mark', () => {
  it('moves focus across #sites rows and to #site-input when the list becomes empty', async () => {
    await openOptions({ pack: 'en-es', disabledSites: ['alpha.com', 'beta.com', 'gamma.com'] });
    expect(rowLabels('sites')).toEqual(['alpha.com', 'beta.com', 'gamma.com']);

    // Remove middle item (beta.com) -> focus moves to next row (gamma.com)
    const middleBtn = rowButton('sites', 1);
    middleBtn.focus();
    middleBtn.click();
    await flush();
    expect(rowLabels('sites')).toEqual(['alpha.com', 'gamma.com']);
    expect(document.activeElement).toBe(rowButton('sites', 1));

    // Remove last item (gamma.com) -> focus moves to previous row (alpha.com)
    const lastBtn = rowButton('sites', 1);
    lastBtn.focus();
    lastBtn.click();
    await flush();
    expect(rowLabels('sites')).toEqual(['alpha.com']);
    expect(document.activeElement).toBe(rowButton('sites', 0));

    // Remove final item (alpha.com) -> focus moves to #site-input
    const onlyBtn = rowButton('sites', 0);
    onlyBtn.focus();
    onlyBtn.click();
    await flush();
    expect(rowLabels('sites')).toEqual([]);
    expect(document.activeElement).toBe(document.getElementById('site-input'));
  });

  it('moves focus across #known rows and to #word-query when the list becomes empty', async () => {
    await openOptions(
      { pack: 'en-es' },
      { apple: 'known', horse: 'known', house: 'known', dog: 'learning' },
    );
    expect(rowLabels('known')).toEqual(['apple', 'horse', 'house']);

    // Remove middle item (horse) -> focus moves to next row (house)
    const middleBtn = rowButton('known', 1);
    middleBtn.focus();
    middleBtn.click();
    await flush();
    expect(rowLabels('known')).toEqual(['apple', 'house']);
    expect(document.activeElement).toBe(rowButton('known', 1));

    // Remove last item (house) -> focus moves to previous row (apple)
    const lastBtn = rowButton('known', 1);
    lastBtn.focus();
    lastBtn.click();
    await flush();
    expect(rowLabels('known')).toEqual(['apple']);
    expect(document.activeElement).toBe(rowButton('known', 0));

    // Remove final item (apple) -> focus moves to #word-query
    const onlyBtn = rowButton('known', 0);
    onlyBtn.focus();
    onlyBtn.click();
    await flush();
    expect(rowLabels('known')).toEqual([]);
    expect(document.activeElement).toBe(document.getElementById('word-query'));
  });

  it('moves focus across #learning rows and to #word-query when the list becomes empty', async () => {
    await openOptions(
      { pack: 'en-es' },
      { dog: 'learning', door: 'learning', duck: 'learning', dust: 'learning', apple: 'known' },
    );
    expect(rowLabels('learning')).toEqual(['dog', 'door', 'duck', 'dust']);

    const learningButton = (rowIdx: number, kind: 'known' | 'take-back') => {
      const li = document.querySelectorAll('#learning li')[rowIdx]!;
      return kind === 'take-back'
        ? li.querySelector<HTMLButtonElement>('button.take-back')!
        : li.querySelector<HTMLButtonElement>('button:not(.take-back)')!;
    };

    // Remove middle row (door) via "Take back" -> focus stays on row 1 (duck) "Take back"
    const midTakeBack = learningButton(1, 'take-back');
    midTakeBack.focus();
    midTakeBack.click();
    await flush();
    expect(rowLabels('learning')).toEqual(['dog', 'duck', 'dust']);
    expect(document.activeElement).toBe(learningButton(1, 'take-back'));

    // Remove middle row (duck) via "I know it" -> focus stays on row 1 (dust) "I know it"
    const midKnown = learningButton(1, 'known');
    midKnown.focus();
    midKnown.click();
    await flush();
    expect(rowLabels('learning')).toEqual(['dog', 'dust']);
    expect(document.activeElement).toBe(learningButton(1, 'known'));

    // Remove last row (dust) via "Take back" -> focus moves to previous row (dog) "Take back"
    const lastTakeBack = learningButton(1, 'take-back');
    lastTakeBack.focus();
    lastTakeBack.click();
    await flush();
    expect(rowLabels('learning')).toEqual(['dog']);
    expect(document.activeElement).toBe(learningButton(0, 'take-back'));

    // Remove final item (dog) via "I know it" -> focus moves to #word-query
    const onlyKnown = learningButton(0, 'known');
    onlyKnown.focus();
    onlyKnown.click();
    await flush();
    expect(rowLabels('learning')).toEqual([]);
    expect(document.activeElement).toBe(document.getElementById('word-query'));
  });

  it('moves focus to the previous row when removing the last of three #learning rows with "I know it"', async () => {
    await openOptions(
      { pack: 'en-es' },
      { dog: 'learning', door: 'learning', duck: 'learning' },
    );
    const li = document.querySelectorAll('#learning li')[2]!;
    const lastKnown = li.querySelector<HTMLButtonElement>('button:not(.take-back)')!;
    lastKnown.focus();
    lastKnown.click();
    await flush();
    expect(rowLabels('learning')).toEqual(['dog', 'door']);
    const prevLi = document.querySelectorAll('#learning li')[1]!;
    expect(document.activeElement).toBe(prevLi.querySelector('button:not(.take-back)'));
  });

  it('does not steal focus when a list re-renders while focus is elsewhere', async () => {
    await openOptions({ pack: 'en-es', disabledSites: ['alpha.com'] }, { dog: 'learning' });
    const query = document.getElementById('word-query') as HTMLInputElement;
    query.focus();
    expect(document.activeElement).toBe(query);

    data.set('settings', { pack: 'en-es', disabledSites: [] });
    for (const fn of listeners) fn({ settings: { newValue: data.get('settings') } }, 'local');
    await flush();

    expect(rowLabels('sites')).toEqual([]);
    expect(document.activeElement).toBe(query);
  });
});
