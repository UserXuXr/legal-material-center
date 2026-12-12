import { businessBlocks, cleanBusiness } from "./model.js";
import { wrapText, svgText, svgPage } from "../materials/pages.js";
import { rasterWithFont } from "../shared/raster.js";
import { imageAndTextPDF } from "../shared/pdf.js";

// Text and actual tables use the same validated content as Word. Oversized rows
// continue on another page, with the column headers repeated.
export function businessPages(input) {
  const d=cleanBusiness(input), width=794, height=1123, left=55, right=739, bottom=1030;
  const parts=[]; let body="", y=72;
  const next=()=>{if(parts.length>=200)throw Error("文书超过200页，请拆分");parts.push(body);body="";y=72;};
  const lines=(value,size=16,lineHeight=25,bold=false)=>{
    for(const line of wrapText(value,right-left,size)){
      if(y+lineHeight>bottom)next();
      body+=svgText(line,left,y,size,bold?'font-weight="bold"':"");y+=lineHeight;
    }
    y+=10;
  };
  lines(d.title,24,34,true);
  const blocks=businessBlocks(d);
  for(const [index,block] of blocks.entries()){
    if(block.type!=="table"){
      if(block.type==="heading"){
        // Keep short questions with their answer and short emails with their headers.
        let needed=wrapText(block.text,right-left,18).length*29+10;
        for(let j=index+1;j<blocks.length&&blocks[j].type==='paragraph';j++){
          needed+=wrapText(blocks[j].text,right-left,16).length*25+10;
          if(d.kind!=='email')break;
        }
        if(y+Math.max(80,needed<=bottom-72?needed:80)>bottom)next();
      }
      lines(block.text,block.type==="heading"?18:16,block.type==="heading"?29:25,block.type==="heading");
      continue;
    }
    const sum=block.widths.reduce((a,b)=>a+b,0), widths=block.widths.map(v=>(right-left)*v/sum);
    const size=block.headers.length>6?11:13,lh=size+7;
    const cellLines=row=>row.map((v,i)=>wrapText(v,widths[i]-14,size));
    const heads=cellLines(block.headers), headHeight=Math.max(...heads.map(a=>a.length))*lh+14;
    if(headHeight>bottom-100)throw Error("表头过长，请缩短表头或拆分列");
    function draw(cells,count,isHeader){
      const h=count*lh+14;let x=left;
      for(let c=0;c<cells.length;c++){
        body+=`<rect x="${x}" y="${y}" width="${widths[c]}" height="${h}" fill="${isHeader?'#edf1ee':'#fff'}" stroke="#b0bbb2" stroke-width="0.7"/>`;
        cells[c].forEach((line,i)=>{body+=svgText(line,x+7,y+size+7+i*lh,size,isHeader?'font-weight="bold"':"");});x+=widths[c];
      }
      y+=h;
    }
    const header=()=>draw(heads,Math.max(...heads.map(a=>a.length)),true);
    if(y+headHeight+lh+24>bottom)next();
    header();
    for(const row of block.rows){
      const cells=cellLines(row);let offset=0,total=Math.max(...cells.map(a=>a.length));
      if(total*lh+14<=bottom-72-headHeight && y+total*lh+14>bottom){next();header();}
      while(offset<total){
        let capacity=Math.floor((bottom-y-14)/lh);
        if(capacity<1){next();header();capacity=Math.floor((bottom-y-14)/lh);}
        if(capacity<1)throw Error("表格无法容纳，请减少列数或表头长度");
        const n=Math.min(capacity,total-offset);
        draw(cells.map(a=>a.slice(offset,offset+n)),n,false);offset+=n;
        if(offset<total){next();header();}
      }
    }
    y+=18;
  }
  if(body)next();
  return parts.map((part,i)=>svgPage(width,height,part,"业务材料",i+1,parts.length));
}
export async function businessPDF(input,dependencies={}){
  const pages=businessPages(input), images=[];
  for(const page of pages)images.push(await (dependencies.rasterize||rasterWithFont)(page));
  const blob=await imageAndTextPDF(pages,images,{dimensions:()=>[595.28,841.89],...(dependencies.fontLoader?{fontLoader:dependencies.fontLoader}:{}),...(dependencies.Parser?{Parser:dependencies.Parser}:{})});
  return {blob,page_count:pages.length};
}
