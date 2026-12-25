/** Extract one complete JSON object without inventing or repairing missing content. */
export function parseModelJson(raw) {
  const text=String(raw || '');
  for(let start=0;start<text.length;start++) {
    if(text[start]!=='{')continue;
    let depth=0,quoted=false,escaped=false;
    for(let i=start;i<text.length;i++) {
      const c=text[i];
      if(quoted){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quoted=false;continue;}
      if(c==='"'){quoted=true;continue;}
      if(c==='{')depth++;else if(c==='}')depth--;
      if(depth===0){try{return JSON.parse(text.slice(start,i+1));}catch{break;}}
    }
  }
  throw new Error('模型未返回完整的结构化评价，请重试或切换模型');
}
