import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {SEO_ROUTES,PRERENDERED_ROUTES,DEFAULT_META,injectSeoMeta,renderMetaTags} from '../server/seoMeta';

const SHELL='<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="description" content="old default"><meta name="robots" content="index,follow"><link rel="canonical" href="https://oravini.com/old"><meta property="og:title" content="old og"><meta name="twitter:card" content="summary"><title>Old Title</title></head><body><div id="root"></div></body></html>';

test('public marketing routes carry index,follow metadata',()=>{
 for(const route of ['/','/oravini','/video-marketing-landing','/audit','/work-with-us','/compare']){
  const meta=SEO_ROUTES[route];assert.ok(meta,`missing SEO meta for ${route}`);
  // The homepage description is the one place the brand name is intentionally
  // omitted (it leads with the product keywords instead).
  if(route!=='/'&&route!=='/oravini')assert.match(meta.description,/Oravini/i);
  assert.ok(meta.canonical.startsWith('https://oravini.com'));
  assert.equal(meta.robots??'index,follow','index,follow');
 }
 assert.equal(PRERENDERED_ROUTES['/'],'home.html');
 assert.equal(PRERENDERED_ROUTES['/oravini'],'home.html');
 for(const r of ['/manychat-alternative','/vs/manychat','/instagram-dm-automation','/webinar-platform','/dm-automation-for-coaches','/dm-automation-for-real-estate-agents','/dm-automation-for-fitness-coaches','/dm-automation-for-salons','/webinar-platform-for-coaches','/webinar-platform-for-course-creators','/vs/chatfuel','/vs/kajabi','/vs/webinarjam','/automated-webinar-platform','/comment-to-dm-automation','/what-is-oravini','/competitor-analysis-for-creators','/ai-content-ideas-for-creators','/instagram-carousel-generator','/webinar-and-vsl-hosting','/compare/oravini-vs-multiple-creator-tools','/compare','/faq']){
  assert.ok(PRERENDERED_ROUTES[r],`missing prerender mapping for ${r}`);
  assert.equal(PRERENDERED_ROUTES[r],`${r.slice(1).replace(/\//g,'-')}.html`);
  const meta=SEO_ROUTES[r];assert.ok(meta,`missing SEO meta for ${r}`);
  assert.equal(meta.canonical,`https://oravini.com${r}`);
 }
});

test('utility routes are noindex',()=>{
 for(const route of ['/login','/select-plan','/onboarding','/verify-phone','/preview','/apply'])assert.equal(SEO_ROUTES[route].robots,'noindex,follow');
});

test('/brandverse is retired: no SEO entry, /work-with-us owns the canonical page',()=>{
 assert.equal(SEO_ROUTES['/brandverse'],undefined);
 assert.ok(SEO_ROUTES['/work-with-us'],'missing SEO meta for /work-with-us');
 assert.equal(SEO_ROUTES['/work-with-us'].canonical,'https://oravini.com/work-with-us');
});

test('injectSeoMeta replaces shell defaults without duplicating tags',()=>{
 const html=injectSeoMeta(SHELL,SEO_ROUTES['/preview']);
 assert.equal((html.match(/name="description"/g)||[]).length,1);
 assert.equal((html.match(/rel="canonical"/g)||[]).length,1);
 assert.equal((html.match(/property="og:title"/g)||[]).length,1);
 assert.equal((html.match(/name="twitter:card"/g)||[]).length,1);
 assert.equal((html.match(/<title>/g)||[]).length,1);
 assert.ok(html.includes(`<title>${SEO_ROUTES['/preview'].title}</title>`));
 assert.ok(html.includes(`<link rel="canonical" href="https://oravini.com/preview" />`));
 assert.ok(!html.includes('old default')&&!html.includes('Old Title'));
});

test('injected attribute values are escaped',()=>{
 const html=renderMetaTags({title:'A "quoted" <title>',description:'5 > 3 & "ok"',canonical:'https://oravini.com/'});
 assert.ok(!html.includes('"quoted" <title>')&&html.includes('&quot;quoted&quot;'));
 assert.ok(html.includes('5 &gt; 3 &amp; &quot;ok&quot;'));
});

test('robots.txt allows crawling and references the sitemap',()=>{
 const robots=readFileSync(new URL('../client/public/robots.txt',import.meta.url),'utf8');
 assert.match(robots,/User-agent: \*/);
 assert.match(robots,/Allow: \//);
 assert.match(robots,/Disallow: \/api\//);
 assert.ok(!/Disallow: \/\s*$/m.test(robots),'robots.txt must not block the whole site');
 assert.match(robots,/Sitemap: https:\/\/oravini\.com\/sitemap\.xml/);
});

test('sitemap.xml lists only public pages',()=>{
 const sitemap=readFileSync(new URL('../client/public/sitemap.xml',import.meta.url),'utf8');
 for(const p of ['/','/oravini','/privacy','/terms','/work-with-us','/compare','/manychat-alternative','/vs/manychat','/instagram-dm-automation','/webinar-platform','/dm-automation-for-coaches','/dm-automation-for-real-estate-agents','/dm-automation-for-fitness-coaches','/dm-automation-for-salons','/webinar-platform-for-coaches','/webinar-platform-for-course-creators','/vs/chatfuel','/vs/kajabi','/vs/webinarjam','/automated-webinar-platform','/comment-to-dm-automation','/what-is-oravini','/competitor-analysis-for-creators','/ai-content-ideas-for-creators','/instagram-carousel-generator','/webinar-and-vsl-hosting','/compare/oravini-vs-multiple-creator-tools','/faq'])assert.ok(sitemap.includes(`<loc>https://oravini.com${p==='/'?'/':p}</loc>`),`sitemap missing ${p}`);
 for(const p of ['/api/','/dashboard','/admin','/onboarding','/select-plan','/preview','/apply','/brandverse'])assert.ok(!sitemap.includes(`oravini.com${p}`),`sitemap must not list ${p}`);
 assert.ok(existsSync(new URL('../client/public/robots.txt',import.meta.url)));
 assert.equal(DEFAULT_META.canonical,'https://oravini.com/');
});

test('blog index and every post have prerendered routes, metadata and sitemap entries',async()=>{
 const {BLOG_POSTS,BLOG_INDEX_META}=await import('../client/src/pages/blogData');
 assert.ok(BLOG_POSTS.length>=3,'expected at least 3 launch posts');
 const sitemap=readFileSync(new URL('../client/public/sitemap.xml',import.meta.url),'utf8');
 assert.equal(PRERENDERED_ROUTES['/blog'],'blog.html');
 assert.ok(SEO_ROUTES['/blog'],'missing SEO meta for /blog');
 assert.equal(SEO_ROUTES['/blog'].title,BLOG_INDEX_META.title);
 assert.ok(sitemap.includes('<loc>https://oravini.com/blog</loc>'),'sitemap missing /blog');
 for(const p of BLOG_POSTS){
  const route=`/blog/${p.slug}`;
  assert.equal(PRERENDERED_ROUTES[route],`blog-${p.slug}.html`,`missing prerender mapping for ${route}`);
  const meta=SEO_ROUTES[route];assert.ok(meta,`missing SEO meta for ${route}`);
  assert.equal(meta.title,p.title);
  assert.equal(meta.canonical,`https://oravini.com${route}`);
  assert.equal(meta.robots??'index,follow','index,follow');
  assert.ok(sitemap.includes(`<loc>https://oravini.com${route}</loc>`),`sitemap missing ${route}`);
  assert.ok(p.description.length>80&&p.description.length<200,`description length off for ${p.slug}`);
  assert.ok(p.sections.length>=3,`post ${p.slug} needs at least 3 sections`);
  assert.match(p.datePublished,/^\d{4}-\d{2}-\d{2}$/);
  for(const r of p.related)assert.ok(r.href.startsWith('/'),`related link must be internal: ${r.href}`);
 }
 assert.ok(existsSync(new URL('../client/src/pages/blogPages.tsx',import.meta.url)));
});
test('robots.txt explicitly allows AI search bots and keeps private routes blocked for each',()=>{
 const robots=readFileSync(new URL('../client/public/robots.txt',import.meta.url),'utf8');
 for(const bot of ['OAI-SearchBot','Claude-SearchBot','Claude-User','PerplexityBot','Googlebot','Bingbot']){
  const m=robots.match(new RegExp(`User-agent: ${bot}\\n([\\s\\S]*?)\\n\\n`));
  assert.ok(m,bot+' group missing');
  assert.match(m![1],/Allow: \//);
  assert.match(m![1],/Disallow: \/api\//);
  assert.match(m![1],/Disallow: \/admin/);
 }
});
test('no user-facing Brandverse branding on the public landing pages',()=>{
 for(const f of ['../client/src/pages/OraviniLanding.tsx','../client/src/pages/Landing.tsx']){
  assert.ok(!/Brandverse/.test(readFileSync(new URL(f,import.meta.url),'utf8')),f);
 }
});
