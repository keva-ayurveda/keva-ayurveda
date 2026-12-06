import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countWords, decodeEntities, findElements, findFirstByAttrs, hasClass, normaliseText, parseAttrs, parseDoc, visibleText } from './html';

test('decodeEntities: numeric, hex and named; unknown names are left alone', () => {
  assert.equal(decodeEntities('Doctor&#8217;s &amp; Guide &#x2014; ok'), 'Doctor’s & Guide — ok');
  assert.equal(decodeEntities('[&hellip;] &nbsp;&notareal; &constructor;'), '[…]  &notareal; &constructor;');
  assert.equal(decodeEntities('&#0; &#99999999999;'), '&#0; &#99999999999;');
});

test('normaliseText collapses whitespace, including non-breaking spaces', () => {
  assert.equal(normaliseText('  a \n\t b  c '), 'a b c');
});

test('parseAttrs: quoting styles, bare attributes, entities, first duplicate wins', () => {
  const a = parseAttrs(` name='robots' content="a &amp; b" data-blog-body class=x class="y" `);
  assert.equal(a['name'], 'robots');
  assert.equal(a['content'], 'a & b');
  assert.equal(a['data-blog-body'], '');
  assert.equal(a['class'], 'x');
  assert.equal('constructor' in parseAttrs(''), false);
  assert.equal(hasClass(parseAttrs('class="a entry-content  b"'), 'entry-content'), true);
  assert.equal(hasClass(parseAttrs('class="entry-content-wide"'), 'entry-content'), false);
});

test('parseDoc ignores markup inside comments, scripts and styles', () => {
  const doc = parseDoc('<!-- <h1>no</h1> --><script>var s = "<h1>no</h1>";</script><style>h1 > a {}</style><h1>yes</h1>');
  assert.deepEqual(findElements(doc, 'h1').map((e) => e.inner), ['yes']);
});

test('parseDoc copes with ">" inside quoted attribute values', () => {
  const doc = parseDoc('<div data-x="a > b" class="c"><p>t</p></div>');
  const div = findElements(doc, 'div')[0]!;
  assert.equal(div.attrs['data-x'], 'a > b');
  assert.equal(div.inner, '<p>t</p>');
});

test('findElements balances nested elements of the same name', () => {
  const doc = parseDoc('<div id="a"><div id="b">x</div><div id="c"><div>y</div></div></div><div id="d">z</div>');
  const a = findElements(doc, 'div', (at) => at['id'] === 'a')[0]!;
  assert.equal(a.inner, '<div id="b">x</div><div id="c"><div>y</div></div>');
  assert.equal(findElements(doc, 'div').length, 5);
});

test('findElements: void and unclosed elements', () => {
  const doc = parseDoc('<img src="a.png" alt="A"><img src=b.png /><main><p>open');
  assert.deepEqual(findElements(doc, 'img').map((e) => e.attrs['src']), ['a.png', 'b.png']);
  assert.equal(findElements(doc, 'main')[0]!.inner, '<p>open');
});

test('findFirstByAttrs finds by attribute on any tag', () => {
  const doc = parseDoc('<section><div class="x">no</div><section data-blog-body><p>Body</p></section></section>');
  assert.equal(findFirstByAttrs(doc, (a) => 'data-blog-body' in a)?.inner, '<p>Body</p>');
  assert.equal(findFirstByAttrs(doc, (a) => 'nope' in a), null);
});

test('visibleText: inline tags do not split words, block tags do, hidden elements are dropped', () => {
  assert.equal(visibleText('<p><strong>A</strong>yurveda<br>heals</p><p>now</p>'), 'Ayurveda heals now');
  assert.equal(visibleText('<p>a</p><script>b()</script><style>.c{}</style><noscript>d</noscript><svg><title>e</title></svg><!-- f -->g'), 'a g');
  assert.equal(visibleText('<td>Tom &amp; Jerry</td><td>&lt;5%</td>'), 'Tom & Jerry <5%');
});

test('countWords counts tokens with a letter or digit; lone emoji and dashes are not words', () => {
  assert.equal(countWords('🌿 Why Food — matters 2 you | 📞 +91 8050080058'), 7);
  assert.equal(countWords(''), 0);
  assert.equal(countWords('आयुर्वेद is ancient'), 3);
});
