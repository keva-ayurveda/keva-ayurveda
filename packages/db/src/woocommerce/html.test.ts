import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeEntities, excerpt, plainText, safeImageUrl, safeLinkUrl, sanitizeHtml } from './html';

test('decodes named, decimal and hex entities; leaves unknown names', () => {
  assert.equal(decodeEntities('Tea &amp; Honey &#8211; 50&nbsp;g &#x2019;s &bogus;'), 'Tea & Honey – 50 g ’s &bogus;');
});

test('removes scripts, styles, iframes and other active content with their content', () => {
  const out = sanitizeHtml(
    '<p>Keep</p><script>alert(1)</script><style>p{}</style><iframe src="https://x.example"></iframe>' +
      '<object data="x"><param name="a"></object><svg><script>1</script></svg><form><input value="x"></form><noscript>n</noscript>',
  );
  assert.equal(out, '<p>Keep</p>');
});

test('an unclosed script drops everything after it', () => {
  assert.equal(sanitizeHtml('<p>a</p><script>steal()'), '<p>a</p>');
});

test('strips event handlers, style, class and data attributes', () => {
  const out = sanitizeHtml('<p onclick="x()" style="color:red" class="c" data-x="1" ONMOUSEOVER=y()>Hi <b onload=z>there</b></p>');
  assert.equal(out, '<p>Hi <b>there</b></p>');
});

test('drops javascript:, vbscript: and data: URLs, including obfuscated ones', () => {
  for (const href of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' java\tscript:alert(1)', 'jav&#x61;script:alert(1)', 'jav&#9;ascript:x', 'vbscript:x', 'data:text/html,<b>']) {
    assert.equal(sanitizeHtml(`<a href="${href}">link</a>`), 'link', href);
  }
  assert.equal(sanitizeHtml('<img src="javascript:alert(1)" alt="x"><p>t</p>'), '<p>t</p>');
  assert.equal(sanitizeHtml('<img src="data:image/png;base64,AAAA"><p>t</p>'), '<p>t</p>');
});

test('keeps safe links and images with allowed attributes only', () => {
  assert.equal(
    sanitizeHtml('<a href="https://ex.example/a?b=1&amp;c=2" title="T" target="_blank" rel="x">go</a>'),
    '<a href="https://ex.example/a?b=1&amp;c=2" title="T">go</a>',
  );
  assert.equal(sanitizeHtml('<a href="/product/x/">x</a>'), '<a href="/product/x/">x</a>');
  assert.equal(sanitizeHtml('<a href="mailto:a@example.com">m</a>'), '<a href="mailto:a@example.com">m</a>');
  assert.equal(
    sanitizeHtml('<img src="https://cdn.example/a.jpg" alt="A &quot;b&quot;" width="300" height="abc" onerror="x">'),
    '<img src="https://cdn.example/a.jpg" alt="A &quot;b&quot;" width="300">',
  );
});

test('unwraps unknown tags, maps h1 to h2 and balances tags', () => {
  assert.equal(sanitizeHtml('<section><h1>Title</h1><font color="red">x</font></section>'), '<h2>Title</h2>x');
  assert.equal(sanitizeHtml('<ul><li>a<li>b'), '<ul><li>a<li>b</li></li></ul>');
  assert.equal(sanitizeHtml('<p>a</strong></p>'), '<p>a</p>');
  assert.equal(sanitizeHtml('<p><b>a</p>'), '<p><b>a</b></p>');
});

test('escapes stray angle brackets and ampersands, keeps entities', () => {
  assert.equal(sanitizeHtml('<p>5 < 6 & 7 > 3 &amp; 1</p>'), '<p>5 &lt; 6 &amp; 7 &gt; 3 &amp; 1</p>');
});

test('removes comments, page-builder shortcodes and empty paragraphs; empty input is null', () => {
  assert.equal(sanitizeHtml('<!-- c --><p>[vc_row][vc_column]Text[/vc_column][/vc_row]</p><p>&nbsp;</p><p></p>'), '<p>Text</p>');
  assert.equal(sanitizeHtml('<p>[Note] keep brackets</p>'), '<p>[Note] keep brackets</p>');
  assert.equal(sanitizeHtml(''), null);
  assert.equal(sanitizeHtml('<p> </p><script>x</script>'), null);
  assert.equal(sanitizeHtml(undefined), null);
});

test('URL helpers', () => {
  assert.equal(safeLinkUrl('//cdn.example/x'), 'https://cdn.example/x');
  assert.equal(safeLinkUrl('tel:+911234'), 'tel:+911234');
  assert.equal(safeLinkUrl('ftp://x'), null);
  assert.equal(safeImageUrl('http://a.example/x.jpg'), 'http://a.example/x.jpg');
  assert.equal(safeImageUrl('/relative.jpg'), null);
});

test('plain text and excerpt', () => {
  assert.equal(plainText('<p>One</p><p>Two &amp; <b>three</b></p><script>x</script>'), 'One Two & three');
  assert.equal(excerpt('short'), 'short');
  const long = 'word '.repeat(60);
  const e = excerpt(long, 50)!;
  assert.ok(e.length <= 50 && e.endsWith('…'), e);
  assert.equal(excerpt('   '), null);
});
