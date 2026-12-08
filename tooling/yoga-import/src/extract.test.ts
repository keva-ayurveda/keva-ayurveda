import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildRedirects, extractCatalog, extractChallenge } from './extract.js';

const bundle =
  'var G={meru_dhanda:{id:`meru_dhanda`,title:`Meru Dhanda`,subtitle:`Spine {& Back}`,description:`A 60-day program, with {braces} inside.`,duration:60,category:`spine_joint`,price_inr:1499,icon:`x`,days:{1:`123`,2:`456`}},' +
  'arthritis_care:{id:`arthritis_care`,name:`Arthritis Management`,category:[`spine_joint`],duration_days:null,description:`Soon.`,coming_soon:!0,vimeo_showcases:{},icon:`y`},' +
  'pregnancy_gdm:{id:`pregnancy_gdm`,title:`GDM`,subtitle:`s`,description:`d`,duration:30,category:`womens_health`,showcase:`999`,icon:`z`},' +
  'trimester_3:{id:`trimester_3`,title:`Third`,subtitle:`s`,description:`d`,duration:4,category:`womens_health`,days:{1:`1`,3:`3`}}};' +
  'var ju=[{id:`spine_joint`,icon:`spine`,name:`Spine & Joint Care`,courseIds:[`meru_dhanda`,`arthritis_care`]},{id:`womens_health`,icon:`f`,name:`Women\'s Health`,courseIds:[`pregnancy_gdm`,`trimester_3`]}];' +
  'var Jp=[{id:`seedling`,emoji:`a`,name:`Seedling`,tagline:`First breath`,duration:`15–20 mins/day`,tier:`Gentle`,color:`#fff`,medal:`m`},{id:`sapling`,emoji:`b`,name:`Sapling`,tagline:`Roots`,duration:`20–30 mins/day`,tier:`Beginner`,color:`#fff`,medal:`m`}],' +
  'Yp=[{id:`experience`,q:`Your experience?`,options:[`Complete beginner`,`Regular practitioner`]}],' +
  'Xp=[`Why yoga therapy is different from exercise yoga`,' + Array.from({ length: 20 }, (_, i) => '`Talk ' + (i + 2) + '`').join(',') + '],' +
  'Zp={default:[{sanskrit:`Tadasana`,english:`Mountain Pose`}],"Back pain":[{sanskrit:`Tadasana`,english:`Mountain Pose`},{sanskrit:`Balasana`,english:`Child\'s Pose`}]};';

test('extractCatalog reads categories in order with slugs', () => {
  const { categories } = extractCatalog(bundle);
  assert.deepEqual(categories, [
    { slug: 'spine-joint', name: 'Spine & Joint Care', position: 0 },
    { slug: 'womens-health', name: "Women's Health", position: 1 },
  ]);
});

test('extractCatalog reads a live course with lessons, ignoring braces in strings', () => {
  const c = extractCatalog(bundle).courses.find((x) => x.slug === 'meru-dhanda');
  assert.ok(c);
  assert.equal(c.title, 'Meru Dhanda');
  assert.equal(c.subtitle, 'Spine {& Back}');
  assert.equal(c.description, 'A 60-day program, with {braces} inside.');
  assert.equal(c.lengthDays, 60);
  assert.equal(c.categorySlug, 'spine-joint');
  assert.equal(c.status, 'live');
  assert.equal(c.pregnancy, false);
  assert.equal(c.lessons.length, 60);
  assert.deepEqual(c.lessons.slice(0, 2), [
    { dayNumber: 1, videoRef: '123' },
    { dayNumber: 2, videoRef: '456' },
  ]);
  assert.equal(c.lessons.filter((l) => l.videoRef === null).length, 58);
  assert.equal(c.lessons[59]?.dayNumber, 60);
});

test('coming_soon entries use name as title and have no lessons', () => {
  const c = extractCatalog(bundle).courses.find((x) => x.slug === 'arthritis-care');
  assert.ok(c);
  assert.equal(c.title, 'Arthritis Management');
  assert.equal(c.status, 'coming_soon');
  assert.equal(c.categorySlug, 'spine-joint');
  assert.deepEqual(c.lessons, []);
});

test('a showcase course without days is coming_soon with zero lessons and is pregnancy-flagged', () => {
  const c = extractCatalog(bundle).courses.find((x) => x.slug === 'pregnancy-gdm');
  assert.ok(c);
  assert.equal(c.status, 'coming_soon');
  assert.deepEqual(c.lessons, []);
  assert.equal(c.pregnancy, true);
});

test('days without a video, inside or after the published days, are emitted with a null videoRef', () => {
  const c = extractCatalog(bundle).courses.find((x) => x.slug === 'trimester-3');
  assert.ok(c);
  assert.equal(c.pregnancy, true);
  assert.deepEqual(c.lessons, [
    { dayNumber: 1, videoRef: '1' },
    { dayNumber: 2, videoRef: null },
    { dayNumber: 3, videoRef: '3' },
    { dayNumber: 4, videoRef: null },
  ]);
});

test('extractCatalog throws when the bundle has no catalogue', () => {
  assert.throws(() => extractCatalog('var a=1;'), /catalogue/i);
});

test('extractChallenge reads levels, quiz, talks and de-duplicated poses', () => {
  const c = extractChallenge(bundle);
  assert.deepEqual(c.levels[0], {
    id: 'seedling',
    name: 'Seedling',
    tagline: 'First breath',
    minutes: '15–20 minutes',
    intensity: 1,
  });
  assert.equal(c.levels[1]?.intensity, 2);
  assert.deepEqual(c.quiz, [
    { id: 'experience', question: 'Your experience?', options: ['Complete beginner', 'Regular practitioner'] },
  ]);
  assert.equal(c.talks[0], 'Why yoga therapy is different from exercise yoga');
  assert.deepEqual(c.poses, [
    { sanskrit: 'Tadasana', english: 'Mountain Pose' },
    { sanskrit: 'Balasana', english: "Child's Pose" },
  ]);
  assert.ok(c.recommend.length > 20);
});

test('buildRedirects maps sitemap paths and adds /kevaayurveda', () => {
  const xml = [
    '/',
    '/about',
    '/courses',
    '/challenge',
    '/guide/first',
    '/course/meru_dhanda',
    '/terms',
  ]
    .map((p) => `<url><loc>https://aurevayoga.com${p}</loc></url>`)
    .join('');
  const r = buildRedirects(xml);
  const to = (from: string) => r.find((x) => x.from === from)?.to;
  assert.equal(to('/'), '/yoga');
  assert.equal(to('/about'), '/yoga');
  assert.equal(to('/courses'), '/yoga/courses');
  assert.equal(to('/challenge'), '/yoga/challenge');
  assert.equal(to('/guide/first'), '/yoga');
  assert.equal(to('/course/meru_dhanda'), '/yoga/courses/meru-dhanda');
  assert.equal(to('/terms'), '/yoga');
  assert.equal(to('/kevaayurveda'), '/yoga');
  assert.equal(r.length, 8);
});

test('a live course with more day entries than its duration keeps them all', () => {
  const b = bundle.replace('duration:4,category:`womens_health`,days:{1:`1`,3:`3`}', 'duration:2,category:`womens_health`,days:{1:`1`,3:`3`}');
  const c = extractCatalog(b).courses.find((x) => x.slug === 'trimester-3');
  assert.equal(c?.lessons.length, 3);
});

test('a truncated array throws instead of looping', () => {
  assert.throws(() => extractCatalog('var ju=[{id:`a`,icon:`b`,name:`c`,courseIds:[`x`'), /end of bundle|catalogue/i);
  assert.throws(() => extractCatalog('var ju=[{id:`a`,icon:`b`,name:`c`,courseIds:[f(x]}]'), /./);
});

test('a course without a title throws', () => {
  const b = bundle.replace('title:`GDM`,', '');
  assert.throws(() => extractCatalog(b), /no title/);
});

test('a course with an unknown category throws', () => {
  const b = bundle.replace('category:`womens_health`,showcase', 'category:`nope`,showcase');
  assert.throws(() => extractCatalog(b), /unknown category/);
});

test('a challenge with other than 21 talks throws', () => {
  const b = bundle.replace('`Talk 21`', '`Talk 21`,`Extra`');
  assert.throws(() => extractChallenge(b), /21 challenge talks/);
});
