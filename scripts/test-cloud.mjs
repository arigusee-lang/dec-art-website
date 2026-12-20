import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';

const bundle = readFileSync('pages-dist/_worker.js');
const {default:worker} = await import('data:text/javascript;base64,'+bundle.toString('base64'));
const origin = 'https://decart-cms-test.pages.dev';
const CMS_PASSWORD = 'temporary-test-only';
const authorization = 'Basic '+Buffer.from('admin:'+CMS_PASSWORD).toString('base64');
const env = {CMS_PASSWORD, GITHUB_TOKEN:'test',DRAFTS:{
  map:new Map(),
  async get(key,type) {
    if(Array.isArray(key)) return new Map(await Promise.all(key.map(async k=>[k,await this.get(k,type)])));
    const value=this.map.get(key)??null;
    return type==='json'?JSON.parse(value):value;
  },
  async put(k,v){this.map.set(k,v);}
}};
function call(path,data,extra={}) {
  const request = new Request(origin+path,{
    headers:{origin,authorization,'content-type':'application/json','x-decart':'local',...extra},
    method:data?'POST':'GET',body:data?JSON.stringify(data):undefined
  });
  return worker.fetch(request,env);
}
async function api(action,data) {
  const response=await call('/admin/api/'+action,data);
  const result=await response.json();
  assert.equal(response.status,200,result.error);
  return result;
}
test('requires a login, rejects foreign saves and serves admin modules',async()=>{
  for(const path of ['/admin','/admin/api/pages','/admin/app.js']) {
    assert.equal((await call(path,null,{authorization:''})).status,401);
    assert.equal((await call(path)).status,200);
  }
  assert.equal((await call('/admin/api/save/glavnaya',{}, {origin:'https://example.org'})).status,403);
  assert.equal((await call('/admin/api/publish',{target:'live'})).status,403);
});
test('all cloud previews match the local build',async()=>{
  for(const {slug,path} of await api('pages')){
    const page=await api('read/'+slug);
    const {html}=await api('preview/'+slug,{...page,images:page.gallery?.images});
    assert.ok(html===readFileSync('dist/'+path,'utf8'),slug);
  }
});
test('stages JPEGs privately and publishes one revision to cms-test',async t=>{
  const page=await api('read/glavnaya');
  const jpg=Buffer.from('ffd8'+'00'.repeat(20)+'ffd9','hex').toString('base64');
  const image=await api('upload',{big:jpg,small:jpg});
  const path=image.src.slice(5);
  assert.equal((await call(path,null,{authorization:''})).status,401);
  assert.equal((await call(path)).status,200);
  const draft={...page,text:page.text+'<a href="'+image.href+'"><img src="'+image.src+'"></a>',images:page.gallery?.images};
  const saved=await api('save/glavnaya',draft);
  assert.equal((await api('read/glavnaya')).revision,saved.revision);
  assert.equal((await call('/admin/api/save/glavnaya',draft)).status,409);
  const sha=process.env.CF_PAGES_COMMIT_SHA || execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
  let published=false;
  t.mock.method(globalThis,'fetch',async(url,{method,body})=>{
    if(url.endsWith('/git/ref/heads/cms-test')) return Response.json({object:{sha}});
    if(url.endsWith('/git/commits/'+sha)) return Response.json({tree:{sha}});
    if(url.endsWith('/git/trees')) {
      const paths=JSON.parse(body).tree.map(x=>x.path);
      assert.ok(paths.includes(path.slice(1)) && paths.includes('content/pages/glavnaya.html'));
    }
    if(method==='PATCH'){
      assert.ok(url.endsWith('/git/refs/heads/cms-test'));
      published=true;
    }
    return Response.json({sha:'b'.repeat(40)});
  });
  await api('publish',{target:'cloudflare'});
  assert.ok(published);
});
