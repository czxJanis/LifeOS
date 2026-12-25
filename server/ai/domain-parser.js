/** Deterministic fallback for common non-financial records. */
export function parseDomainActions(text, date) {
  let m;
  const first = value => String(value || '').split(/[，,；;\n]/)[0].trim();
  const field = label => text.split(/[，,；;\n]/).map(s => s.trim()).find(s => s.startsWith(label))?.slice(label.length).replace(/^[：:\s]+/, '').trim();
  if ((m=text.match(/^(?:请|帮我|给我|麻烦)?(?:写(?:一篇)?|记录|新增|添加)?日记[：:]\s*([\s\S]+)/))) return [{ type:'add_diary', data:{ content:m[1].trim(),date } }];
  if ((m=text.match(/(?:新增|添加)(?:一个)?爱好[：:\s]*([^，,。]+)/))) return [{type:'add_hobby',data:{name:m[1].trim(),note:text}}];
  if ((m=text.match(/(?:读完|看完|听完)(?:了)?(?:一本书|一部电影|一部剧|电影|书籍|书|剧集|专辑)?\s*《([^》]+)》/))) {
    const kind=/读完/.test(text)?'book':/听完/.test(text)?'music':/剧集|电视剧/.test(text)?'series':'movie';
    const rating=text.match(/(?:评分|打分|评|打|给)?\s*(\d(?:\.\d+)?)\s*分/);
    return [{type:'add_media',data:{title:m[1],kind,status:kind==='book'?'读完':kind==='music'?'听完':'看完',...(rating?{rating:Number(rating[1])}:{}),finishedAt:date,review:field('感想')||field('评价')||''}}];
  }
  if ((m=text.match(/^(?:请|帮我)?(?:记录|新增|添加)(?:一次)?旅行[：:\s]*([^，,。]+)/))) return [{type:'add_trip',data:{title:first(m[1]),place:first(m[1]),region:field('地区')||'',startDate:date,highlights:field('见闻')||''}}];
  if ((m=text.match(/(?:新增|添加|设定)(?:一个)?(?:职业)?目标[：:\s]*([^，,。]+)/))) return [{type:'add_career_goal',data:{title:first(m[1]),detail:field('说明')||'',targetDate:field('截止日期')||'',progress:Number(text.match(/进度\s*(\d+(?:\.\d+)?)%/)?.[1]||0)}}];
  if ((m=text.match(/(?:新增|添加)工作经历[：:\s]*([^，,。]+)/))) return [{type:'add_career_experience',data:{company:first(m[1]),role:field('职位')||'',start:field('开始日期')||'',highlights:field('成果')?[field('成果')]:[]}}];
  if ((m=text.match(/(?:新增|添加)教育经历[：:\s]*([^，,。]+)/))) return [{type:'add_career_education',data:{school:first(m[1]),major:field('专业')||'',degree:field('学历')||''}}];
  if ((m=text.match(/(?:新增|添加)(?:续费|订阅)[：:\s]*([^，,。]+)/))) return [{type:'add_subscription',data:{provider:first(m[1]),amount:Number(text.match(/(?:金额|费用)[：:\s]*(\d+(?:\.\d+)?)/)?.[1]||0),expireDate:field('到期日期')||''}}];
  if ((m=text.match(/(?:新增|添加)证件[：:\s]*([^，,。]+)/))) return [{type:'add_credential',data:{title:first(m[1]),type:field('类型')||'其他',number:field('号码')||'',expireDate:field('到期日期')||''}}];
  if ((m=text.match(/(?:新增|添加)(?:资金)?账户[：:\s]*([^，,。]+)/))) return [{type:'add_account',data:{name:first(m[1]),openingBalance:Number(text.match(/余额[：:\s]*(\d+(?:\.\d+)?)/)?.[1]||0),bucket:'daily'}}];
  if ((m=text.match(/(?:新增|添加)(?:应用账号|密码账号)[：:\s]*([^，,。]+)/))) return [{type:'add_vault_account',data:{app:first(m[1]),account:field('账号')||'',password:field('密码')||''}}];
  if ((m=text.match(/(?:更新|修改)(?:我的)?(?:身高)[：:\s]*(\d+(?:\.\d+)?)/))) return [{type:'update_body_profile',data:{height:Number(m[1])}}];
  return [];
}
