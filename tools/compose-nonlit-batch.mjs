import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {composeLocal} from './nonlit-authoring.mjs';

export async function composeFile(input,output,root){
 const request=JSON.parse(await fs.readFile(input,'utf8'));
 if(!root)root=JSON.parse(await fs.readFile(path.resolve('local_data/nonlit-library-location.json'),'utf8')).root;
 const result=await composeLocal(root,request);
 if(!result.batch)throw Error('此命令需要nonlit-compose-batch/2多case清单');
 await fs.mkdir(path.dirname(path.resolve(output)),{recursive:true});
 await fs.writeFile(output,JSON.stringify(result.batch,null,2));
 await fs.writeFile(output+'.authoring.json',JSON.stringify({quality:result.quality,cases:result.packs.map(p=>({project:p.project,facts:p.facts,generation:p.generation}))},null,2));
 return result;
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
 try{const [input,output,root]=process.argv.slice(2);if(!input||!output)throw Error('用法：node tools/compose-nonlit-batch.mjs 案件清单.json 输出.batch.json [素材库路径]');const r=await composeFile(input,output,root);console.log(`已合成${r.packs.length}个case、${r.batch.documents.length}份文书；可直接导入批量制作。`);}catch(e){console.error(e.message);process.exitCode=1;}
}
