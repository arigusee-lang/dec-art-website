import { build } from 'esbuild';
import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { assets } from './site.mjs';

const output = 'pages-dist';
const files = root => readdirSync(root, {recursive:true,withFileTypes:true})
  .filter(entry => entry.isFile()).map(entry => entry.parentPath.replaceAll('\\','/') + '/' + entry.name);
const text = path => readFileSync(path,'utf8').replace(/\r\n/g,'\n');
const templates = Object.fromEntries([...files('src'), ...files('content')]
  .filter(p => /\.(html|json|js|css)$/.test(p))
  .map(p => [p.startsWith('src/') ? p.slice(4) : '../'+p, text(p)]));
const admin = Object.fromEntries(files('admin').filter(p => /^admin\/[a-z-]+\.(js|html|css)$/.test(p))
  .map(p => ['/'+p,text(p)]));
const images = assets.flatMap(files).filter(p => /^(img\/gallery\/|files\/WowSlider\/Images\/)/.test(p));
const sha = process.env.CF_PAGES_COMMIT_SHA || execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error('Invalid Pages commit');
rmSync(output,{recursive:true,force:true});
cpSync('dist',output,{recursive:true});
writeFileSync(output+'/_routes.json', JSON.stringify({version:1,include:[
  '/admin','/admin/*','/img/gallery/big/cms-*','/img/gallery/small/cms-*','/files/WowSlider/Images/cms-*'
],exclude:[]}));
writeFileSync(output+'/404.html','<!doctype html><title>404</title><h1>404</h1>');
await build({
  entryPoints:['cloud/worker.mjs'],outfile:output+'/_worker.js',bundle:true,format:'esm',
  platform:'neutral',external:['node:*'],target:'es2022',
  plugins:[{name:'snapshot',setup(builder){
    builder.onResolve({filter:/\/source\.mjs$/},()=>({path:'snapshot',namespace:'cms'}));
    builder.onLoad({filter:/.*/,namespace:'cms'},()=>({contents:
      'const templates='+JSON.stringify(templates)+';const images=new Set('+JSON.stringify(images)+');'+
      'export const source=p=>templates[p], isAsset=p=>images.has(p), admin='+JSON.stringify(admin)+
      ', sha='+JSON.stringify(sha)+';'
    }));
  }}]
});
