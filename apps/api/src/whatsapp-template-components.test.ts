import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTemplateComponents } from './lib/whatsapp';

test('image header: one header component with the link', () => {
  assert.deepEqual(
    buildTemplateComponents({
      to: '919876543210',
      template: 't',
      headerImage: { link: 'https://x.test/a.jpg' },
      bodyParams: ['Asha'],
    }),
    [
      { type: 'header', parameters: [{ type: 'image', image: { link: 'https://x.test/a.jpg' } }] },
      { type: 'body', parameters: [{ type: 'text', text: 'Asha' }] },
    ],
  );
});

test('text header unchanged', () => {
  assert.deepEqual(buildTemplateComponents({ to: '919876543210', template: 't', headerParams: ['A'] }), [
    { type: 'header', parameters: [{ type: 'text', text: 'A' }] },
  ]);
});

test('image and text header together throw', () => {
  assert.throws(
    () =>
      buildTemplateComponents({
        to: '919876543210',
        template: 't',
        headerParams: ['A'],
        headerImage: { link: 'https://x.test/a.jpg' },
      }),
    /one header/,
  );
});

test('no params gives no components', () => {
  assert.deepEqual(buildTemplateComponents({ to: '919876543210', template: 't' }), []);
});
