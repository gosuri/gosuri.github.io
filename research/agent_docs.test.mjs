import test from 'node:test';
import assert from 'node:assert/strict';
import { readDocument, siteSettings, canonicalUrl, predictionTwin } from './agent_docs.mjs';
import { predictionIndex, recentPredictionIndex, postsIndex } from './agent_docs.mjs';
import { postTwin, pageTwin, homeTwin } from './agent_docs.mjs';
import { llmsIndex } from './agent_docs.mjs';

const site = { url: 'https://www.gregosuri.com', baseurl: '', title: 'Greg Osuri', description: 'I build things.' };
const prediction = {
  title: 'Machines will schedule other machines', date: '2022-11-03',
  speaker: 'Greg Osuri', speaker_status: 'attributed',
  theme: 'ai-agents', theme_title: 'AI Agents', theme_page: '/predictions/ai-agents/',
  slug_id: '2022-11-03-machines-will-schedule-other-machines-rya4',
  permalink: '/predictions/ai-agents/2022-11-03-machines-will-schedule-other-machines-rya4/',
  source: 'Akash Weekly - November 2nd 2022 (Akash Network)',
  source_url: 'https://www.youtube.com/watch?v=XQVGt-fdKPY&t=654s', timestamp: '00:10:54',
  quote: 'Machines will schedule other machines.\n\nPermissionless compute.',
  context: 'An editorial note.',
};

test('readDocument separates body and literal front matter', () => {
  const result = readDocument('---\ntitle: "A title"\nquote: |\n  first\n\n  third\n---\n\nBody\n');
  assert.equal(result.fm.quote, 'first\n\nthird');
  assert.equal(result.body, '\nBody\n');
  assert.throws(() => readDocument('body only'), /front matter/);
});

test('siteSettings handles actual quoted comments and folded description', () => {
  const config = 'title: Greg Osuri\nurl: "https://www.gregosuri.com" # matches CNAME\nbaseurl: "/preview/" # optional\ndescription: > # folded\n  I build things\n  for people\nnext: value\n';
  assert.deepEqual(siteSettings(config), { url: site.url, baseurl: '/preview', title: 'Greg Osuri', description: 'I build things for people' });
  assert.equal(siteSettings('url: "https://example.com/"\nbaseurl: "" # comment\n').baseurl, '');
  assert.throws(() => siteSettings('url: relative\n'), /absolute origin/);
});

test('canonicalUrl preserves the configured host and optional baseurl', () => {
  assert.equal(canonicalUrl(site, '/about/'), 'https://www.gregosuri.com/about/');
  assert.equal(canonicalUrl({ ...site, baseurl: '/preview' }, '/'), 'https://www.gregosuri.com/preview/');
  for (const bad of ['about/', '/about', '/../about/', '/about/?x']) assert.throws(() => canonicalUrl(site, bad), /directory permalink/);
});

test('predictionTwin separates the quote from annotation and formats the known citation', () => {
  const md = predictionTwin(prediction, site);
  assert.ok(md.includes('> Machines will schedule other machines.\n>\n> Permissionless compute.'));
  assert.ok(md.includes('## Context — site annotation, not spoken\n\nAn editorial note.'));
  assert.ok(md.includes('- **Cite as:** Greg Osuri, "Machines will schedule other machines," Akash Weekly - November 2nd 2022 (Akash Network), 3 Nov 2022, 00:10:54. https://www.youtube.com/watch?v=XQVGt-fdKPY&t=654s'));
  assert.ok(md.includes('- **Attribution:** attributed'));
  assert.ok(md.includes(`- **Canonical:** ${site.url}${prediction.permalink}`));
});

test('predictionTwin credits a named other speaker in metadata and citation', () => {
  const md = predictionTwin({ ...prediction, speaker: 'Sunny Aggarwal' }, site);
  assert.ok(md.includes('- **Speaker:** Sunny Aggarwal'));
  assert.ok(md.includes('- **Cite as:** Sunny Aggarwal, "Machines will schedule other machines,"'));
  assert.ok(!md.includes('- **Speaker:** Greg Osuri'));
});

test('predictionTwin keeps an uncertain speaker neutral', () => {
  const md = predictionTwin({ ...prediction, speaker: 'Unknown', speaker_status: 'uncertain' }, site);
  assert.ok(md.includes('- **Speaker:** Unknown'));
  assert.ok(md.includes('- **Attribution:** uncertain'));
  assert.ok(md.includes('- **Cite as:** Unknown, "Machines will schedule other machines,"'));
  assert.ok(!md.includes('- **Speaker:** Greg Osuri'));
});

test('predictionTwin escapes markdown without rewriting spoken punctuation', () => {
  const md = predictionTwin({ ...prediction, quote: '[literal] *stars* _under_ `code` <tag> & “smart”—dash\n- bullet\n1. numbered\n~~~\n===\n---' }, site);
  assert.ok(md.includes('> \\[literal\\] \\*stars\\* \\_under\\_ \\`code\\` \\<tag\\> &amp; “smart”—dash'));
  assert.ok(md.includes('> \\- bullet\n> 1\\. numbered'));
  assert.ok(md.includes('> \\~\\~\\~\n> \\=\\=\\=\n> \\---'));
});

test('predictionTwin omits missing, empty and whitespace-only context', () => {
  for (const context of [undefined, '', '   \n']) assert.ok(!predictionTwin({ ...prediction, context }, site).includes('## Context'));
});

test('predictionIndex groups themes then sorts dates and IDs, without copying quotes', () => {
  const entries = [
    { ...prediction, date: '2024-01-01', slug_id: '2024-01-01-z', title: 'Latest' },
    { ...prediction, theme: 'z-cloud', theme_title: 'Cloud', date: '2021-01-01', slug_id: '2021-01-01-a', title: 'Cloud title' },
    { ...prediction, date: '2022-11-03', slug_id: '2022-11-03-b', title: 'Second' },
    { ...prediction, date: '2022-11-03', slug_id: '2022-11-03-a', title: 'First' },
  ];
  const copy = structuredClone(entries);
  const md = predictionIndex(entries, { site });
  assert.ok(md.startsWith('# All 4 predictions\n'));
  assert.ok(md.indexOf('## ai-agents') < md.indexOf('## z-cloud'));
  assert.ok(md.indexOf('2022-11-03-a — First') < md.indexOf('2022-11-03-b — Second'));
  assert.ok(md.indexOf('2022-11-03-b — Second') < md.indexOf('2024-01-01-z — Latest'));
  assert.equal(md.match(/https:\/\//g).length, 1);
  assert.ok(!md.includes(prediction.quote));
  assert.deepEqual(entries, copy);
});

test('predictionIndex scopes a theme with measured year counts', () => {
  const entries = [prediction, { ...prediction, date: '2024-01-01', slug_id: '2024-01-01-x', title: 'New title' }];
  const md = predictionIndex(entries, { site, theme: 'ai-agents' });
  assert.ok(md.startsWith('# AI Agents 2 predictions'));
  assert.ok(md.includes('Years: 2022 (1); 2024 (1)'));
  assert.ok(md.includes('2024-01-01-x — New title'));
  assert.ok(predictionIndex([], { site }).startsWith('# All 0 predictions'));
});

test('recentPredictionIndex links the newest 50 twins with a stable tie break', () => {
  const entries = Array.from({ length: 52 }, (_, i) => ({
    ...prediction,
    date: i < 3 ? '2026-07-29' : new Date(Date.UTC(2026, 6, 29 - i)).toISOString().slice(0, 10),
    slug_id: `${i < 3 ? '2026-07-29' : '2026-01-01'}-${String(51 - i).padStart(2, '0')}`,
    title: `Statement ${i}`,
    permalink: `/predictions/ai-agents/item-${i}/`,
  }));
  const copy = structuredClone(entries);

  const md = recentPredictionIndex(entries, site);

  assert.ok(md.startsWith('# 50 recent predictions\n'));
  assert.equal((md.match(/^- /gm) || []).length, 50);
  assert.ok(md.indexOf('/item-2/index.md') < md.indexOf('/item-1/index.md'));
  assert.ok(md.indexOf('/item-1/index.md') < md.indexOf('/item-0/index.md'));
  assert.ok(md.includes('[Statement 2](https://www.gregosuri.com/predictions/ai-agents/item-2/index.md)'));
  assert.ok(!md.includes('/item-50/index.md)'));
  assert.ok(!md.includes('/item-51/index.md)'));
  assert.deepEqual(entries, copy);
});

test('postsIndex is newest-first and points external essays to a nonempty local twin', () => {
  const posts = [
    { fm: { title: 'Local' }, body: 'Body', date: '2011-01-01', permalink: '/2011/01/01/local/' },
    { fm: { title: 'External', link: 'https://example.com/essay/' }, body: '', date: '2020-01-01', permalink: '/2020/01/01/external/' },
  ];
  const md = postsIndex(posts, site);
  assert.ok(md.indexOf('2020-01-01 —') < md.indexOf('2011-01-01 —'));
  assert.ok(md.includes('[External](https://www.gregosuri.com/2020/01/01/external/index.md) — Original: https://example.com/essay/'));
});

test('postsIndex names the collection when given a noun', () => {
  const md = postsIndex([{ fm: { title: 'Review' }, body: 'Body', date: '2026-11-27', permalink: '/2026/11/27/review/' }], site, { noun: 'book reviews' });
  assert.ok(md.startsWith('# 1 book reviews'));
});

test('postTwin gives external-only essays an explicit pointer, date and canonical URL', () => {
  const md = postTwin({ fm: { title: 'External essay', link: 'https://example.com/essay/' }, body: '\n', date: '2020-01-02', permalink: '/2020/01/02/external/' }, site);
  assert.ok(md.includes('- **Date:** 2020-01-02'));
  assert.ok(md.includes('- **Canonical:** https://www.gregosuri.com/2020/01/02/external/'));
  assert.ok(md.includes('published externally; no local body is available.'));
  assert.ok(md.includes('Original: https://example.com/essay/'));
});

test('republished essays keep their original canonical while index links stay local with a baseurl', () => {
  const post = {
    fm: {
      title: 'Republished essay', original_publisher: 'Akash Network',
      original_url: 'https://akash.network/blog/original/',
      canonical_url: 'https://akash.network/blog/original/',
      link: 'https://example.com/obsolete/',
    },
    body: 'The complete essay.', date: '2020-01-02', permalink: '/2020/01/02/republished/',
  };
  const previewSite = { ...site, baseurl: '/preview' };
  const twin = postTwin(post, previewSite);
  assert.ok(twin.includes('- **Canonical:** https://akash.network/blog/original/'));
  assert.ok(twin.includes('Original: [Akash Network](https://akash.network/blog/original/)'));
  assert.ok(twin.includes('The complete essay.'));
  assert.ok(!twin.includes('no local body'));
  assert.ok(!twin.includes('https://example.com/obsolete/'));

  const index = postsIndex([post], previewSite);
  assert.ok(index.includes('[Republished essay](https://www.gregosuri.com/preview/2020/01/02/republished/index.md)'));
  assert.ok(index.includes('Original: [Akash Network](https://akash.network/blog/original/)'));
  assert.ok(!index.includes('https://example.com/obsolete/'));
});

test('postTwin keeps a local canonical when source attribution has no canonical override', () => {
  const twin = postTwin({
    fm: { title: 'Recovered essay', original_url: 'https://example.com/original/' },
    body: 'Recovered text.', date: '2020-01-02', permalink: '/2020/01/02/recovered/',
  }, { ...site, baseurl: '/preview' });
  assert.ok(twin.includes('- **Canonical:** https://www.gregosuri.com/preview/2020/01/02/recovered/'));
  assert.ok(twin.includes('Original: https://example.com/original/'));
  assert.ok(twin.includes('Recovered text.'));
});

test('postTwin converts both Liquid highlight terminators and preserves code literals', () => {
  const code = 'usage: terraform <command> [<args>]\necho "{{ literal }} &amp;"\n';
  for (const end of ['{% endhighlight %}', '{% endhighlight sh%}']) {
    const body = ['Intro with `<return>`.', '', '{% highlight sh%}', code + end, '', '~~~text', '<literal> {{ preserved }} &amp;', '~~~', '', '- parent', '  - child'].join('\n');
    const md = postTwin({ fm: { title: 'Code' }, body, date: '2015-01-01', permalink: '/2015/01/01/code/' }, site);
    assert.ok(md.includes('```sh\n' + code + '```'));
    assert.ok(md.includes('~~~text\n<literal> {{ preserved }} &amp;\n~~~'));
    assert.ok(md.includes('`<return>`'));
    assert.ok(md.includes('- parent\n  - child'));
    assert.ok(!md.includes('{%'));
  }
});

test('postTwin replaces iframes with links and preserves surrounding writing', () => {
  const body = 'Before.\n\n<center><iframe src="http://www.youtube.com/embed/X1PNp_YggAA" allowfullscreen></iframe></center>\n<br/>\nAfter.';
  const md = postTwin({ fm: { title: 'Video' }, body, date: '2016-11-23', permalink: '/2016/11/23/video/' }, site);
  assert.ok(md.includes('Before.'));
  assert.ok(md.includes('[Embedded video](http://www.youtube.com/embed/X1PNp_YggAA)'));
  assert.ok(md.includes('After.'));
  assert.ok(!md.includes('<iframe'));
});

test('markdown root-relative images and links are absolute without rewriting code or external destinations', () => {
  const body = [
    '![Diagram](/assets/img/essays/diagram.png "Caption")',
    '[Essay](/2020/01/02/essay/)',
    '[External](https://example.com/essay/)',
    '![External image](//cdn.example.com/image.png)',
    '`![Literal](/assets/literal.png)`',
    '\\[Literal link](/literal/)',
    '```markdown\n![Code](/assets/code.png)\n```',
  ].join('\n\n');
  const twin = postTwin({ fm: { title: 'Pictures' }, body, date: '2020-01-02', permalink: '/2020/01/02/pictures/' }, { ...site, baseurl: '/preview' });
  assert.ok(twin.includes('![Diagram](https://www.gregosuri.com/assets/img/essays/diagram.png "Caption")'));
  assert.ok(twin.includes('[Essay](https://www.gregosuri.com/2020/01/02/essay/)'));
  assert.ok(twin.includes('[External](https://example.com/essay/)'));
  assert.ok(twin.includes('![External image](//cdn.example.com/image.png)'));
  assert.ok(twin.includes('`![Literal](/assets/literal.png)`'));
  assert.ok(twin.includes('\\[Literal link](/literal/)'));
  assert.ok(twin.includes('```markdown\n![Code](/assets/code.png)\n```'));
});

test('pageTwin retains mixed markdown and HTML about content, dates and destinations', () => {
  const body = 'Intro **emphasis**.\n\n### Selected\n\n<ul class="row-list">\n<li><time datetime="2025-05-21">May 2025</time> <a href="https://example.com/testimony?a=1&amp;b=2">Testimony</a> <span>House &amp; Committee</span></li>\n</ul>\n\n[Predictions]({{ "/predictions/" | prepend: site.baseurl }})';
  const md = pageTwin({ title: 'About', body, permalink: '/about/' }, { ...site, baseurl: '/preview' });
  assert.ok(md.includes('Intro **emphasis**.'));
  assert.ok(md.includes('- May 2025 [Testimony](https://example.com/testimony?a=1&b=2) House & Committee'));
  assert.ok(md.includes('[Predictions](https://www.gregosuri.com/preview/predictions/)'));
  assert.ok(!md.includes('<li'));
  assert.ok(!md.includes('{{'));
});

test('homeTwin uses the built main content, including actual recent writing', () => {
  const html = '<header>Do not include nav</header><main class="page-content"><p>Intro.</p><section><h2>Predictions</h2><blockquote><p>“Home GPUs.” — <a href="https://example.com/watch?t=1&amp;x=2">00:00:01</a></p></blockquote><p>Podcast · 2023</p></section><section><h2>Writing</h2><ul><li><time>Feb 2020</time> <a href="/2020/02/01/essay/">A Founder&#39;s Essay</a></li></ul></section></main><footer>Do not include footer</footer>';
  const md = homeTwin({ html, site });
  assert.ok(md.startsWith('# Greg Osuri\n'));
  assert.ok(md.includes('> “Home GPUs.” — [00:00:01](https://example.com/watch?t=1&x=2)'));
  assert.ok(md.includes("Feb 2020 [A Founder's Essay](https://www.gregosuri.com/2020/02/01/essay/)"));
  assert.ok(md.includes('Podcast · 2023'));
  assert.ok(!md.includes('Do not include'));
  assert.throws(() => homeTwin({ html: '<p>Unbuilt</p>', site }), /missing <main>/);
});

test('unrecognized Liquid and HTML fail instead of silently dropping content', () => {
  for (const body of ['{% include secret.html %}', '<table><tr><td>Text</td></tr></table>']) {
    assert.throws(() => pageTwin({ title: 'Future', body, permalink: '/future/' }, site), /Unsupported/);
  }
});

test('llmsIndex measures dynamic file counts and UTF-8 budgets without listing each quote', () => {
  const documents = [
    { permalink: '/', markdown: '# Home\n', kind: 'home' },
    { permalink: '/predictions/', markdown: '12345', kind: 'prediction-index' },
    { permalink: '/predictions/recent/', markdown: '1234567', kind: 'recent-index' },
    { permalink: '/predictions/ai-agents/', markdown: 'ééé', kind: 'theme-index' },
    { permalink: '/predictions/cloud/', markdown: 'x'.repeat(20001), kind: 'theme-index' },
    { permalink: prediction.permalink, markdown: '12345678', kind: 'prediction' },
    { permalink: '/citing/', markdown: '# Citing\n', kind: 'page' },
  ];
  const md = llmsIndex({ site, predictions: [prediction], posts: [], documents, sources: '2' });
  assert.ok(md.includes('1 predictions from 2 talks and podcasts; 0 essays; 7 markdown twins.'));
  assert.ok(md.includes('Recommended title indexes'));
  assert.ok(md.includes('https://www.gregosuri.com/predictions/recent/index.md — ~2 tokens'));
  assert.ok(md.includes('https://www.gregosuri.com/predictions/ai-agents/index.md — ~2 tokens'));
  assert.ok(md.includes('Broad indexes (high cost)'));
  assert.ok(md.includes('https://www.gregosuri.com/predictions/index.md — ~2 tokens'));
  assert.ok(md.includes('https://www.gregosuri.com/predictions/cloud/index.md — ~5,001 tokens'));
  assert.ok(md.indexOf('/predictions/recent/index.md') < md.indexOf('/predictions/index.md'));
  assert.ok(md.includes('Prediction leaf twins: 1 files; ~2–2 tokens each.'));
  assert.ok(!md.includes('Theme-year'));
  assert.ok(!md.includes('Year index:'));
  assert.ok(md.includes('UTF-8 bytes / 4'));
  assert.ok(md.includes('Citation contract and navigation guide: https://www.gregosuri.com/citing/'));
  assert.ok(!md.includes(prediction.slug_id));
  assert.ok(!md.includes(prediction.quote));
  assert.ok(!md.includes('1,689'));
});

test('llmsIndex fails closed when the recent index exceeds 5000 tokens', () => {
  const documents = [
    { permalink: '/predictions/recent/', markdown: 'x'.repeat(20001), kind: 'recent-index' },
  ];
  assert.throws(
    () => llmsIndex({ site, predictions: [], posts: [], documents, sources: 0 }),
    /Recommended index exceeds 5,000 tokens.*recent/s,
  );
});

test('llmsIndex handles an empty inventory and does not advertise an absent citing page', () => {
  const md = llmsIndex({ site, predictions: [], posts: [], documents: [], sources: 0 });
  assert.ok(md.includes('0 markdown twins.'));
  assert.ok(md.includes('Prediction leaf twins: 0 files.'));
  assert.ok(!md.includes('/citing/'));
  assert.ok(!md.includes('Infinity'));
});
