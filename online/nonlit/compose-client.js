// Production builds must never submit a case to an HTTP endpoint.
export const onlineMode=import.meta.env.PROD;
export async function localRequest(route,options={}){
  if(import.meta.env.PROD)throw Error('原件管理仅在本地工作台可用');
  const response=await fetch('/__nonlit_library/'+route,options);
  let data;
  try{data=await response.json();}catch{throw Error('本地素材库接口未连接。请使用本地开发服务。');}
  if(!response.ok)throw Error(data.error||'素材库读取失败');
  return data;
}
export async function composeCase(request){
  if(import.meta.env.PROD){
    const {composeInBrowser}=await import('./browser-library.js');
    return composeInBrowser(request);
  }
  return localRequest('compose',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(request)});
}
