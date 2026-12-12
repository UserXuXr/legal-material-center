import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import path from 'node:path';
import {composeLocal,loadAuthoringCorpus} from './nonlit-authoring.mjs';

const PREFIX='/__nonlit_library/';
export function nonlitLibraryPlugin(options={}) {
 const pointer=options.pointer||path.resolve('local_data/nonlit-library-location.json');
 let cached,annotations={},root,loadError,mtime;
 async function load(){
  try{
   root=options.root||JSON.parse(await fs.readFile(pointer,'utf8')).root;
   const stat=await fs.stat(path.join(root,'catalog.json'));
   if(cached&&mtime===stat.mtimeMs)return cached;
   mtime=stat.mtimeMs;searchCache=null;
   const data=JSON.parse(await fs.readFile(path.join(root,'catalog.json'),'utf8'));
   if(data.schema_version!=='nonlit-library/1')throw Error('素材库版本不支持');
   try{annotations=JSON.parse(await fs.readFile(path.join(root,'annotations.json'),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
   cached=data;loadError=null;return data;
  }catch(e){loadError=e.message;throw e;}
 }
 const current=m=>({...m,...annotations[m.id]});
 const brief=m=>{
  const {original,text_file,shape_hash,similar_ids,...rest}=current(m);
  return {...rest,similar_count:similar_ids.length,original_url:PREFIX+'original/'+m.id};
 };
 function json(res,status,data){res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(data));}
 const safeId=id=>/^[a-f0-9]{64}$/.test(id);
 let searchCache;
 async function searchTexts(data){
  if(!searchCache){const pairs=await Promise.all(data.items.map(async m=>[m.id,(await fs.readFile(path.join(root,m.text_file),'utf8')).toLowerCase()]));searchCache=new Map(pairs);}
  return searchCache;
 }
 let writeQueue=Promise.resolve();
 async function handler(req,res,next){
  let url;try{url=new URL(req.url,'http://localhost');}catch{return next();}
  if(!url.pathname.startsWith(PREFIX))return next();
  const remote=req.socket.remoteAddress||'';
  if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(remote))return json(res,403,{error:'素材库仅供本机访问'});
  const origin=req.headers.origin;
  if(origin){try{if(new URL(origin).host!==req.headers.host)return json(res,403,{error:'不允许跨站访问本地素材库'});}catch{return json(res,403,{error:'来源无效'});}}
  try{
   const data=await load(),route=url.pathname.slice(PREFIX.length);
   if(req.method==='GET'&&route==='stats'){
    let writing={units:0,sources:0,error:null,source_ids:[]};try{const corpus=await loadAuthoringCorpus(root);writing={units:corpus.units.length,sources:new Set(corpus.units.map(u=>u.source_id)).size,source_ids:[...new Set(corpus.units.map(u=>u.source_id))],error:null};}catch(e){writing.error=e.message;}
    return json(res,200,{schema_version:data.schema_version,created_on:data.created_on,stats:{...data.stats,classification_pending:data.items.map(current).filter(m=>m.disposition==='included'&&m.classification_basis==='unclassified-fallback').length},families:data.families,reviewed:Object.keys(annotations).length,writing});
   }
   if(req.method==='POST'&&route==='compose'){
    if(!String(req.headers['content-type']||'').startsWith('application/json'))return json(res,415,{error:'请提交JSON合成输入'});
    let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>8*1024*1024)return json(res,413,{error:'合成输入超过8MB，请拆批'});}
    return json(res,200,await composeLocal(root,JSON.parse(body)));
   }
   if(req.method==='GET'&&['materials','profiles'].includes(route)){
    const q=(url.searchParams.get('q')||'').trim().toLowerCase().slice(0,200),family=url.searchParams.get('family'),domain=url.searchParams.get('domain'),disposition=url.searchParams.get('disposition')||'included';
    const search=q?await searchTexts(data):null;
    let items=data.items.map(current).filter(m=>(disposition==='all'||m.disposition===disposition)&&(!family||m.family===family)&&(!domain||m.domains.includes(domain))&&(!q||[m.name,m.id,...m.sources.map(s=>s.case_name),search.get(m.id)].join('\n').toLowerCase().includes(q)));
    items.sort((a,b)=>(b.review_status==='preferred')-(a.review_status==='preferred')||b.chars-a.chars||a.id.localeCompare(b.id));
    if(route==='profiles')return json(res,200,{profiles:items.filter(m=>m.disposition==='included'&&m.review_status!=='avoid'&&m.classification_basis!=='unclassified-fallback'&&m.native&&(m.chars>=800||(m.review_status==='preferred'&&m.chars>=250))&&['ok','partial'].includes(m.status)).map(m=>({id:m.id,name:m.name,family:m.family,domains:m.domains,chars:m.chars,units:m.units,features:m.features,similar_group:m.template_group||m.shape_hash,review_status:m.review_status||'automatic'}))});
    const offset=Math.max(0,Number(url.searchParams.get('offset'))||0),limit=Math.min(100,Math.max(1,Number(url.searchParams.get('limit'))||24));
    return json(res,200,{total:items.length,offset,items:items.slice(offset,offset+limit).map(brief)});
   }
   const match=route.match(/^(material|original|review)\/([a-f0-9]{64})$/);
   if(!match)return json(res,404,{error:'素材库接口不存在'});
   const [,action,id]=match,m=data.items.find(m=>m.id===id);
   if(!safeId(id)||!m)return json(res,404,{error:'未找到原件'});
   if(req.method==='GET'&&action==='material')return json(res,200,{...brief(m),text:await fs.readFile(path.join(root,m.text_file),'utf8')});
   if(req.method==='GET'&&action==='original'){
    const file=path.resolve(root,m.original);
    if(!file.startsWith(path.resolve(root,'originals')+path.sep))throw Error('原件路径无效');
    res.setHeader('Content-Type','application/octet-stream');res.setHeader('Content-Disposition',`attachment; filename*=UTF-8''${encodeURIComponent(m.name)}`);res.setHeader('Cache-Control','no-store');
    const stream=createReadStream(file);stream.on('error',()=>{if(!res.headersSent)res.statusCode=404;res.end();});stream.pipe(res);return;
   }
   if(req.method==='POST'&&action==='review'){
    if(!String(req.headers['content-type']||'').startsWith('application/json'))return json(res,415,{error:'请提交JSON标注'});
    let body='';for await(const chunk of req){body+=chunk;if(body.length>8000)return json(res,413,{error:'标注过长'});}
    const patch=JSON.parse(body),allowed=['family','domains','review_status','note'];
    if(Object.keys(patch).some(k=>!allowed.includes(k)))throw Error('标注含不支持的字段');
    if(patch.family&&!data.families[patch.family])throw Error('通用品类无效');
    if(patch.domains&&(!Array.isArray(patch.domains)||!patch.domains.length||patch.domains.some(d=>!['ma','finance','compliance'].includes(d))))throw Error('业务门类无效');
    if(patch.review_status&&!['automatic','preferred','avoid'].includes(patch.review_status))throw Error('样本状态无效');
    if(patch.note!==undefined&&(typeof patch.note!=='string'||patch.note.length>1000))throw Error('备注须在1000字以内');
    // Queue read-modify-write so concurrent reviews cannot lose one another.
    const operation=writeQueue.then(async()=>{
     annotations[id]={...annotations[id],...patch,classification_review:'reviewed',...(patch.family?{family_label:data.families[patch.family],classification_basis:'reviewed'}:{})};
     const dest=path.join(root,'annotations.json');await fs.writeFile(dest+'.tmp',JSON.stringify(annotations,null,2));await fs.rename(dest+'.tmp',dest);
    });writeQueue=operation.catch(()=>{});await operation;
    return json(res,200,brief(m));
   }
   return json(res,405,{error:'请求方式不支持'});
  }catch(e){return json(res,loadError?503:400,{error:loadError?'本地素材库尚未就绪，请先运行导入脚本并设置本地库路径。':e.message});}
 }
 return {name:'nonlit-local-library',configureServer(server){server.middlewares.use(handler);},configurePreviewServer(server){server.middlewares.use(handler);}};
}
