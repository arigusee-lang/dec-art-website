import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {runInNewContext} from 'node:vm';

const bundle = readFileSync('pages-dist/_worker.js');
const {default:worker} = await import('data:text/javascript;base64,'+bundle.toString('base64'));
const {actionState} = await import('data:text/javascript;base64,'+readFileSync('admin/actions.js').toString('base64'));
const {alignPicture} = await import('data:text/javascript;base64,'+readFileSync('admin/images.js').toString('base64'));
const origin = 'https://decart-hwj.pages.dev';
const CMS_PASSWORD = 'temporary-test-only';
const authorization = 'Basic '+Buffer.from('admin:'+CMS_PASSWORD).toString('base64');
const env = {CMS_PASSWORD, GITHUB_TOKEN:'test',DRAFTS:{
  map:new Map(),
  async get(key,type) {
    if(Array.isArray(key)) return new Map(await Promise.all(key.map(async k=>[k,await this.get(k,type)])));
    const value=this.map.get(key)??null;
    return type==='json'?JSON.parse(value):value;
  },
  async put(k,v){this.map.set(k,v);},
  async delete(k){this.map.delete(k);}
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
test('action buttons follow actual edit and draft states',()=>{
  const clean={locked:false,current:{},dirty:false,drafts:[],slug:'glavnaya',deploying:false,canPublish:true};
  assert.deepEqual(actionState(clean),{preview:false,save:false,publish:false});
  assert.deepEqual(actionState({...clean,dirty:true}),{preview:true,save:true,publish:false});
  assert.deepEqual(actionState({...clean,drafts:['glavnaya']}),{preview:true,save:false,publish:true});
  assert.deepEqual(actionState({...clean,drafts:['settings']}),{preview:false,save:false,publish:true});
  assert.deepEqual(actionState({...clean,drafts:['glavnaya'],deploying:true}),{preview:true,save:false,publish:false});
  assert.deepEqual(actionState({...clean,drafts:['glavnaya'],locked:true}),{preview:false,save:false,publish:false});
  assert.equal(actionState({...clean,current:{conflict:true},dirty:true}).save,false);
});
test('SPA registers navigation for both local HTML and Cloudflare canonical URLs',()=>{
  const script=readFileSync('js/site-navigation.js','utf8');
  for(const pathname of ['/menus/view/glavnaya.html','/menus/view/glavnaya','/unrelated']) {
    const listeners=new Map();
    const location=new URL(origin+pathname);
    const window={addEventListener:(name,fn)=>listeners.set(name,fn)};
    window.top=window;
    const document={currentScript:{dataset:{routes:'/menus/view/glavnaya.html /menus/view/fotogalereya.html'}},
      querySelector:()=>null,querySelectorAll:()=>[],addEventListener:(name,fn)=>listeners.set(name,fn)};
    runInNewContext(script,{window,document,location,history:{pushState(){},replaceState(){}},URL,scrollX:0,scrollY:0});
    assert.equal(listeners.has('click'),pathname!=='/unrelated');
    assert.equal(listeners.has('popstate'),pathname!=='/unrelated');
  }
});
test('image alignment preserves dimensions, borders and a surrounding link',()=>{
  const picture={style:{width:'308px',border:'2px solid black',float:'right'},width:308,height:221,removeAttribute(name){assert.equal(name,'align')}};
  const link={style:{},href:'/photo.jpg',removeAttribute(name){assert.equal(name,'align')}};
  for(const [alignment,left,right] of [['left','0px','auto'],['center','auto','auto'],['right','auto','0px']]){
    alignPicture(picture,picture,alignment);
    assert.equal(picture.style.display,'block');
    assert.equal(picture.style.float,'none');
    assert.deepEqual([picture.style.marginLeft,picture.style.marginRight],[left,right]);
    alignPicture(picture,link,alignment);
    assert.deepEqual([link.style.marginLeft,link.style.marginRight],[left,right]);
    assert.equal(link.style.width,'fit-content');
    assert.equal(link.href,'/photo.jpg');
    assert.equal(picture.style.width,'308px');
    assert.equal(picture.style.border,'2px solid black');
    assert.deepEqual([picture.width,picture.height],[308,221]);
  }
});
test('unchanged stored draft does not enable publication',async()=>{
  assert.deepEqual((await api('config')).drafts,[]);
  const page=await api('read/glavnaya');
  await api('save/glavnaya',{...page,images:page.gallery?.images});
  assert.deepEqual((await api('config')).drafts,[]);
});
test('outdated drafts remain readable and require explicit conflict resolution',async()=>{
  const page=await api('read/glavnaya');
  const edited={...page,text:page.text+'<p>Conflict test</p>',images:page.gallery?.images};
  const saved=await api('save/glavnaya',edited);
  const key='draft:glavnaya';
  const stored=JSON.parse(env.DRAFTS.map.get(key));
  env.DRAFTS.map.set(key,JSON.stringify({...stored,base:'outdated'}));
  const conflicted=await api('read/glavnaya');
  assert.equal(conflicted.conflict,true);
  assert.equal(conflicted.revision,saved.revision);
  assert.equal((await api('read/send')).conflict,false);
  assert.equal((await call('/admin/api/save/glavnaya',{...conflicted,images:conflicted.gallery?.images})).status,409);
  assert.equal((await call('/admin/api/publish',{target:'cloudflare'})).status,409);
  const keep={...conflicted,images:conflicted.gallery?.images,choice:'keep'};
  assert.equal((await call('/admin/api/resolve/glavnaya',{...keep,baseRevision:'stale'})).status,409);
  await api('resolve/glavnaya',keep);
  assert.equal((await api('read/glavnaya')).conflict,false);
  assert.equal(JSON.parse(env.DRAFTS.map.get(key)).base,page.revision);
  env.DRAFTS.map.set(key,JSON.stringify({...stored,base:'outdated'}));
  await api('resolve/glavnaya',{choice:'discard',revision:saved.revision,baseRevision:page.revision});
  assert.equal((await api('read/glavnaya')).revision,page.revision);
  assert.equal(env.DRAFTS.map.has(key),false);
});
test('all cloud previews match the local build',async()=>{
  for(const {slug,path} of await api('pages')){
    const page=await api('read/'+slug);
    const {html}=await api('preview/'+slug,{...page,images:page.gallery?.images});
    assert.ok(html===readFileSync('dist/'+path,'utf8'),slug);
  }
});
test('slider effect is validated, saved as a draft and applied to other previews',async()=>{
  const current=await api('read/settings');
  assert.equal(current.sliderEffects.length,17);
  const draft={...current,settings:{...current.settings,sliderEffect:'13',sliderPause:4500}};
  assert.ok((await api('preview/settings',draft)).html.includes('data-effect="13"'));
  assert.ok((await api('preview/settings',draft)).html.includes('data-pause="4500"'));
  assert.equal((await api('read/settings')).revision,current.revision);
  assert.ok((await call('/admin/api/save/settings',{...current,settings:{...current.settings,sliderEffect:'invalid'}})).status>=400);
  const saved=await api('save/settings',draft);
  assert.equal(saved.settings.sliderEffect,'13');
  assert.equal(saved.settings.sliderPause,4500);
  const page=await api('read/avstriyskie');
  assert.ok((await api('preview/avstriyskie',{...page,images:page.gallery?.images})).html.includes('data-effect="13"'));
  assert.ok((await api('preview/avstriyskie',{...page,images:page.gallery?.images})).html.includes('data-pause="4500"'));
  env.DRAFTS.map.delete('draft:settings');
});
test('stages JPEGs privately and publishes one revision to master',async t=>{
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
  let published=false, networkError=false;
  t.mock.method(globalThis,'fetch',async(url,{method,body})=>{
    if(networkError) throw new TypeError('Network unavailable');
    if(url.endsWith('/git/ref/heads/master')) return Response.json({object:{sha:published?'b'.repeat(40):sha}});
    if(url.endsWith('/git/commits/'+sha)) return Response.json({tree:{sha}});
    if(url.endsWith('/git/trees')) {
      const paths=JSON.parse(body).tree.map(x=>x.path);
      assert.ok(paths.includes(path.slice(1)) && paths.includes('content/pages/glavnaya.html'));
    }
    if(method==='PATCH'){
      assert.ok(url.endsWith('/git/refs/heads/master'));
      published=true;
    }
    return Response.json({sha:'b'.repeat(40)});
  });
  networkError=true;
  const unavailable=await api('config');
  assert.deepEqual(unavailable.drafts,['glavnaya']);
  assert.equal(unavailable.canPublish,false);
  assert.ok(unavailable.publishError);
  networkError=false;
  const config=await api('config');
  assert.deepEqual(config.drafts,['glavnaya']);
  assert.equal(config.canPublish,true);
  await api('publish',{target:'cloudflare'});
  assert.ok(published);
  const deploying=await api('config');
  assert.equal(deploying.deploying,true);
  assert.equal(deploying.canPublish,false);
});
