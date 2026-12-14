/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTheme } from './create-theme';
import { toCssVariables } from './css';
import { kevaTheme } from './keva';
import { resolveTextStyle } from './text-style';
import type { Theme } from './types';

test('createTheme overrides one role and keeps the rest', () => {
  const t = createTheme(kevaTheme, { colors: { primary: '#000000' } });
  assert.equal(t.colors.primary, '#000000');
  assert.equal(t.colors.surface, kevaTheme.colors.surface);
  assert.equal(t.space.lg, kevaTheme.space.lg);
  // The base theme is not mutated.
  assert.notEqual(kevaTheme.colors.primary, '#000000');
});

test('createTheme applies overrides in order', () => {
  const t = createTheme(kevaTheme, { colors: { accent: '#111111' } }, { colors: { accent: '#222222' } });
  assert.equal(t.colors.accent, '#222222');
});

test('toCssVariables emits colour, space, radius and font variables', () => {
  const css = toCssVariables(kevaTheme);
  assert.match(css, /^:root\{/);
  assert.match(css, /--color-background:#ecf4e8;/);
  assert.match(css, /--color-text-muted:#3f5547;/);
  assert.match(css, /--space-lg:16px;/);
  assert.match(css, /--radius-card:28px;/);
  assert.match(css, /--font-display:"Outfit", system-ui, sans-serif;/);
});

test('toCssVariables honours a custom selector', () => {
  assert.match(toCssVariables(kevaTheme, '.keva'), /^\.keva\{/);
});

test('resolveTextStyle maps a role to the loaded font family for its weight', () => {
  const s = resolveTextStyle(kevaTheme, 'eyebrow');
  assert.equal(s.fontFamily, kevaTheme.fonts.body.medium);
  assert.equal(s.fontSize, 12);
  assert.equal(s.textTransform, 'uppercase');
  // 0.22em at 12px
  assert.equal(s.letterSpacing, 2.64);
});

test('a theme must define every colour role', () => {
  const { primary: _omit, ...rest } = kevaTheme.colors;
  // @ts-expect-error primary is required
  const broken: Theme = { ...kevaTheme, colors: rest };
  assert.ok(broken);
});
