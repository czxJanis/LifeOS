import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lifeos-ai-'));
process.env.LIFE_OS_DATA_DIR=dir;
const { buildSeedData }=await import('./fixtures/seed.js');
fs.writeFileSync(path.join(dir,'db.json'),JSON.stringify(buildSeedData()));
const { getDb, flush, save }=await import('../server/store.js');
const { chat, chatMessages, createChat, deleteMessage } = await import('../server/ai/index.js');
const { analyzeSection } = await import('../server/ai/analysis.js');
const { parseOfflineActions }=await import('../server/ai/offline.js');
const { executeBatch }=await import('../server/ai/execute-batch.js');
const { extractActions }=await import('../server/ai/actions.js');
const { careerEvidence, validateCareerReview, reappraiseCareer, careerReviewState, CAREER_DIMENSIONS }=await import('../server/services/career-review.js');
const { parseBodyMesh } = await import('../client/src/lib/body-mesh.ts');
const { applyDimensions, buildCenters } = await import('../client/src/lib/body-morph.ts');
const offline=async()=>({ provider:'offline',ready:true,model:'',settings:{} });
const online=async()=>({ provider:'openai',ready:true,model:'test-model',settings:{} });

test.after(()=>{flush();fs.rmSync(dir,{recursive:true,force:true});});

test('offline natural language writes every supported business family and returns persisted receipts',async()=>{
  const cases=[
    ['2020-02-02 更新余额：日常消费2468元','balanceSnapshots',1],
    ['2020-02-03 从储蓄转入日常1357元','transfers',1],
    ['体重60kg，腰围80cm','bodyMetrics',1],
    ['今天练背部24kg，3组10次','workouts',1],
    ['新增爱好：陶艺','hobbies',1],
    ['日记：今天的测试记录，花费35元只是记录内容。','diaries',1],
    ['读完《测试书名》，评分4分','mediaItems',1],
    ['记录旅行：示例城市，见闻：游览了示例景点','trips',1],
    ['新增职业目标：完成作品集，进度20%','careerGoals',1],
    ['新增工作经历：测试公司，职位：产品经理，成果：交付新产品','careerExperiences',1],
    ['新增教育经历：测试学校，专业：软件工程','careerEducation',1],
    ['新增证件：资格证，号码：TEST-1','credentials',1],
    ['新增订阅：云盘，费用：99，到期日期：2027-01-01','subscriptions',1],
    ['新增账户：测试账户，余额：100','accounts',1],
    ['新增应用账号：测试应用，账号：test-user，密码：test-password','vaultAccounts',1],
  ];
  for(const [message,collection,count]of cases){
    const before=getDb()[collection].length;
    const result=await chat(message,undefined,{statusProvider:offline});
    assert.equal(result.actions.length,count,message+' '+result.reply);
    assert.equal(getDb()[collection].length,before+count,message);
    const persisted=JSON.parse(fs.readFileSync(path.join(dir,'db.json'),'utf8'));
    for(const action of result.actions)assert.ok(persisted[collection].some(row=>row.id===action.record.id),message);
  }
  assert.equal(getDb().careerExperiences.at(-1).role,'产品经理');
  assert.equal(getDb().subscriptions.at(-1).amount,99);
  assert.equal(getDb().vaultAccounts.at(-1).account,'test-user');
});

test('queries and hypothetical examples do not create business records',async()=>{
  for(const message of ['体重60kg正常吗？','如果午餐花35元会超预算吗','举例：记录腰围78cm','不要记录体重60kg','帮我分析训练24kg3组10次']){
    assert.deepEqual(parseOfflineActions(message),[],message);
    const before=getDb().transactions.length+getDb().bodyMetrics.length+getDb().workouts.length;
    await chat(message,undefined,{statusProvider:offline});
    assert.equal(getDb().transactions.length+getDb().bodyMetrics.length+getDb().workouts.length,before,message);
  }
});

test('online model actions execute and save, even when the model omits a save claim',async()=>{
  const before=getDb().careerExperiences.length;
  const result=await chat('新增工作经历：星河公司，职位：工程师',undefined,{statusProvider:online,generate:async()=>JSON.stringify({type:'add_career_experience',data:{company:'星河公司',role:'工程师'}})});
  assert.equal(result.actions.length,1);
  assert.equal(getDb().careerExperiences.length,before+1);
  assert.match(result.reply,/已保存/);
  const record=result.actions[0].record;
  const update=await chat('修改星河公司的职位为高级工程师',result.chatId,{statusProvider:online,generate:async()=>JSON.stringify({type:'update_career_experience',data:{id:record.id,role:'高级工程师'}})});
  assert.equal(update.actions[0].record.role,'高级工程师');
});

test('model cannot turn a query into a mutation or falsely acknowledge a save',async()=>{
  const before=getDb().bodyMetrics.length;
  const result=await chat('我的体重是多少？',undefined,{statusProvider:online,generate:async()=> '已记录。\n```json\n{"type":"add_body_metric","data":{"weight":88}}\n```'});
  assert.equal(result.actions.length,0);
  assert.equal(getDb().bodyMetrics.length,before);
  assert.doesNotMatch(result.reply,/已记录|已保存/);
  const noAction=await chat('记录一个新的职业规划',undefined,{statusProvider:online,generate:async()=> '已保存好了。'});
  assert.equal(noAction.actions.length,0);
  assert.match(noAction.reply,/尚未写入/);
});

test('ambiguous edits, invalid numeric input and unknown actions have no side effects',()=>{
  const before=JSON.stringify(getDb().transactions);
  const edited=executeBatch([{type:'update_transaction',data:{amount:100}}],'修改账目金额为100元');
  assert.equal(edited.results.length,0);assert.equal(JSON.stringify(getDb().transactions),before);
  assert.equal(executeBatch([{type:'add_body_metric',data:{weight:-10}}],'记录体重-10kg').results.length,0);
  assert.equal(executeBatch([{type:'execute_sql',data:{sql:'DELETE'}}],'保存数据').results.length,0);
  const beforeMem=JSON.stringify(getDb().memories);
  assert.equal(executeBatch([{type:'forget',data:{text:''}}],'忘掉').results.length,0);
  assert.equal(JSON.stringify(getDb().memories),beforeMem);
  assert.equal(extractActions('{"type":"add_diary","data":{"content":"test"}}').actions.length,1);
});

function validReview(sources){
  const source=sources[0];
  return JSON.stringify({summary:'依据实际档案，建议补齐可验证成果。',metrics:CAREER_DIMENSIONS.map(d=>({key:d.key,score:65,confidence:'medium',judgment:'已有能力基础，需要更多交付证据。',evidence:[{sourceId:source.id,quote:source.text.slice(0,80),relevance:'档案展示了职业定位与能力储备。'}],limitation:'没有外部市场数据，不能据此比较同行。',nextStep:'补充一个带成果指标的项目案例。'}))});
}

test('career model review retains evidence, model provenance and stale detection',async()=>{
  const sources=careerEvidence();
  const normalized=validateCareerReview(validReview(sources),sources);
  assert.equal(normalized.metrics.length,5);
  assert.equal(normalized.score,65);
  const result=await reappraiseCareer({generate:async(messages)=>{assert.match(messages[0].content,/不输出内部思维链/);return {text:validReview(sources),model:'test-evaluator',provider:'openai'};}});
  assert.equal(result.review.model,'test-evaluator');assert.equal(careerReviewState().stale,false);
  getDb().careerProfile.summary='new information';
  assert.equal(careerReviewState().stale,true);
});

test('fabricated evidence, incomplete model output and provider failure preserve the previous review',async()=>{
  const sources=careerEvidence(), malformed=JSON.parse(validReview(sources));
  malformed.metrics[0].evidence[0].quote='档案里不存在的获奖事实';
  assert.throws(()=>validateCareerReview(JSON.stringify(malformed),sources),/不存在/);
  assert.throws(()=>validateCareerReview('{"summary":',sources),/完整/);
  const previous=getDb().careerReview;
  await assert.rejects(reappraiseCareer({generate:async()=>{throw new Error('model unavailable');}}),/unavailable/);
  assert.equal(getDb().careerReview,previous);
});

test('career edits during inference cannot save a stale evaluation',async()=>{
  const sources=careerEvidence(),previous=getDb().careerReview;
  await assert.rejects(reappraiseCareer({generate:async()=>{getDb().careerProfile.summary='changed while evaluating';return {text:validReview(sources),model:'test',provider:'openai'};}}),/档案已更新/);
  assert.equal(getDb().careerReview,previous);
});

test('bundled mesh and responsive morph produce finite vertices and valid indices', () => {
  const blob = fs.readFileSync(new URL('../client/public/models/body.bin', import.meta.url));
  const buffer = blob.buffer.slice(blob.byteOffset, blob.byteOffset + blob.byteLength);
  const mesh = parseBodyMesh(buffer);
  const centers = buildCenters(mesh.positions);
  const positions = new Float32Array(mesh.positions.length);
  const normals = new Float32Array(mesh.normals.length);
  applyDimensions(mesh.positions, mesh.indices, { height: 167, bust: 89, waist: 72, hip: 95 }, centers, positions, normals);
  assert.ok(positions.length > 1000);
  assert.ok(positions.every(Number.isFinite));
  assert.ok(normals.every(Number.isFinite));
  assert.ok(mesh.indices.every(index => index < positions.length / 3));
  const other = new Float32Array(positions.length);
  applyDimensions(mesh.positions, mesh.indices, { height: 185, bust: 105, waist: 90, hip: 110 }, centers, other, normals);
  assert.notDeepEqual(positions, other);
});

test('male bundled mesh morphs against the male band baseline', () => {
  const blob = fs.readFileSync(new URL('../client/public/models/male-body.bin', import.meta.url));
  const buffer = blob.buffer.slice(blob.byteOffset, blob.byteOffset + blob.byteLength);
  const mesh = parseBodyMesh(buffer);
  const centers = buildCenters(mesh.positions);
  const positions = new Float32Array(mesh.positions.length);
  const normals = new Float32Array(mesh.normals.length);
  // 男性基准三围（94 / 73 / 103）= 模型实测值：比例全为 1，保持原形
  applyDimensions(mesh.positions, mesh.indices, { height: 175, bust: 94, waist: 73, hip: 103 }, centers, positions, normals, 'male');
  assert.ok(positions.every(Number.isFinite));
  assert.ok(normals.every(Number.isFinite));
  for (let i = 0; i < positions.length; i += 1) {
    assert.ok(Math.abs(positions[i] - mesh.positions[i]) < 1e-5, `vertex ${i} drifted`);
  }
  assert.ok(mesh.indices.every(index => index < positions.length / 3));
  // 三围偏离基准时按比例形变
  const larger = new Float32Array(positions.length);
  applyDimensions(mesh.positions, mesh.indices, { height: 175, bust: 104, waist: 83, hip: 113 }, centers, larger, normals, 'male');
  assert.notDeepEqual(positions, larger);
  // 同一组三围用女性基准缩放结果不同：基准按性别选择
  const femaleBands = new Float32Array(positions.length);
  applyDimensions(mesh.positions, mesh.indices, { height: 175, bust: 104, waist: 83, hip: 113 }, centers, femaleBands, normals);
  assert.notDeepEqual(larger, femaleBands);
});

test('configured model gateway performs a real HTTP inference request with sufficient output budget',async t=>{
  const http=await import('node:http');
  const sources=careerEvidence(),previousSettings=getDb().settings;
  let received;
  const model=http.createServer(async(req,res)=>{
    let body='';for await(const chunk of req)body+=chunk;
    received=JSON.parse(body);
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({choices:[{message:{content:validReview(sources)}}]}));
  }).listen(0,'127.0.0.1');
  await new Promise(resolve=>model.once('listening',resolve));
  t.after(async()=>{getDb().settings=previousSettings;model.closeAllConnections();await new Promise(resolve=>model.close(resolve));});
  getDb().settings={provider:'openai',openaiBaseUrl:'http://127.0.0.1:'+model.address().port+'/v1',openaiKey:'local-test',openaiModel:'test-http-model',ollamaUrl:'http://127.0.0.1:1'};
  const result=await reappraiseCareer();
  assert.equal(result.review.model,'test-http-model');
  assert.equal(received.max_tokens,2800);
  assert.equal(received.messages[1].role,'user');
  assert.ok(JSON.parse(received.messages[1].content).sources.length);
});

test('AI status and requests keep endpoints and keys paired across a settings change', async t => {
  const { getStatus } = await import('../server/ai/status.js');
  const { completeForStatus } = await import('../server/ai/model.js');
  const db = getDb();
  const previous = db.settings;
  t.after(() => { db.settings = previous; });
  db.settings = { provider: 'openai', openaiBaseUrl: 'https://old.invalid/v1', openaiKey: 'fixture-old-key', openaiModel: 'old-model' };
  const stale = await getStatus(true);
  db.settings = { ...db.settings, openaiBaseUrl: 'https://new.invalid/v1', openaiKey: 'fixture-new-key', openaiModel: 'new-model' };
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'https://new.invalid/v1/chat/completions');
    assert.equal(options.headers.Authorization, 'Bearer fixture-new-key');
    assert.equal(JSON.parse(options.body).model, 'new-model');
    return Response.json({ choices: [{ message: { content: '测试回复' } }] });
  });
  assert.throws(() => completeForStatus([], stale), { status: 503 });
  assert.equal(fetchMock.mock.callCount(), 0);
  const current = await getStatus();
  assert.equal(current.model, 'new-model');
  assert.doesNotMatch(JSON.stringify(current), /fixture-new-key/);
  assert.equal(await completeForStatus([], current), '测试回复');
  assert.equal(fetchMock.mock.callCount(), 1);
});

test('a slower probe cannot replace the status after switching AI offline', async t => {
  const { getStatus } = await import('../server/ai/status.js');
  const db = getDb();
  const previous = db.settings;
  t.after(() => { db.settings = previous; });
  db.settings = { provider: 'ollama', ollamaUrl: 'http://127.0.0.1:12345' };
  const probe = Promise.withResolvers();
  t.mock.method(globalThis, 'fetch', () => probe.promise);
  const inFlight = getStatus(true);
  db.settings = { provider: 'offline' };
  assert.equal((await getStatus(true)).provider, 'offline');
  probe.resolve(Response.json({ models: [{ name: 'fixture-ollama' }] }));
  assert.equal((await inFlight).provider, 'offline');
  assert.equal((await getStatus()).provider, 'offline');
});

test('write failures roll back the current batch instead of leaving duplicate-prone records',t=>{
  const before=structuredClone(getDb().diaries);
  const rename=fs.renameSync;
  t.mock.method(fs,'renameSync',()=>{throw new Error('simulated disk failure');});
  assert.throws(()=>executeBatch([{type:'add_diary',data:{content:'rollback test'}}],'日记：rollback test'),/已撤回/);
  assert.deepEqual(getDb().diaries,before);
  fs.renameSync.mock.restore();
  assert.equal(fs.renameSync,rename);
  flush();
});

test('equal-value records stay separate and body units normalize to kg/cm',async()=>{
  const result=await chat('2020-02-04 储蓄余额1357元，日常消费余额1357元',undefined,{statusProvider:offline});
  assert.equal(result.actions.length,2);
  assert.equal(new Set(result.actions.map(action=>action.record.accountId)).size,2);
  assert.deepEqual(result.actions.map(action=>action.record.balance),[1357,1357]);
  const body=await chat('记录体重130斤，腰围0.8米',undefined,{statusProvider:offline});
  assert.equal(body.actions[0].record.weight,65);assert.equal(body.actions[0].record.waist,80);
});

test('explicit memory survives a new session and ambiguous deletion keeps both entries', async () => {
  const first = await chat('记住：我喜欢周日复盘', undefined, { statusProvider: offline });
  await chat('记住：我喜欢周日散步', first.chatId, { statusProvider: offline });
  const next = createChat();
  const recalled = await chat('你还记得我喜欢哪天复盘吗？', next.id, { statusProvider: offline });
  assert.match(recalled.reply, /周日复盘/);
  assert.doesNotMatch(recalled.reply, /周日散步/);
  const ambiguous = await chat('忘掉周日', next.id, { statusProvider: offline });
  assert.match(ambiguous.reply, /找到多条记忆/);
  assert.equal(getDb().memories.filter(memory => memory.text.includes('周日')).length, 2);
});

test('deleting a message during inference cancels its proposed write', async () => {
  const session = createChat();
  const before = getDb().careerExperiences.length;
  await assert.rejects(chat('新增工作经历：待取消公司，职位：工程师', session.id, {
    statusProvider: online,
    generate: async () => {
      const message = chatMessages(session.id).at(-1);
      flush();
      const saved = JSON.parse(fs.readFileSync(path.join(dir, 'db.json'), 'utf8'));
      assert.deepEqual(saved.chats.find(row => row.id === session.id).messages, []);
      deleteMessage(session.id, message.id);
      return JSON.stringify({ type: 'add_career_experience', data: { company: '待取消公司', role: '工程师' } });
    },
  }), /已取消/);
  assert.equal(getDb().careerExperiences.length, before);
});

test('a failed AI save rolls back both messages and retry commits the input and action once', async t => {
  const session = createChat();
  flush();
  const before = getDb().balanceSnapshots.length;
  const message = '2020-03-05 更新余额：日常消费 2468 元';
  const options = { statusProvider: offline, requestId: '5c100e99-fc98-413a-aaf4-f43c3a2233a0' };
  const rename = fs.renameSync;
  const failure = t.mock.method(fs, 'renameSync', (source, target) => {
    if (path.basename(target) === 'db.json') throw new Error('simulated AI commit failure');
    return rename(source, target);
  });
  try {
    await assert.rejects(chat(message, session.id, options), { status: 500 });
  } finally {
    failure.mock.restore();
  }
  assert.deepEqual(getDb().chats.find(row => row.id === session.id).messages, []);
  assert.ok(!chatMessages(session.id).some(row => row.content === message));
  assert.equal(getDb().balanceSnapshots.length, before);
  assert.equal(getDb().chatRequests[options.requestId], undefined);

  const retry = await chat(message, session.id, options);
  const replay = await chat(message, session.id, options);
  assert.equal(retry.actions.length, 1);
  assert.equal(replay.reply, retry.reply);
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'db.json'), 'utf8'));
  const messages = saved.chats.find(row => row.id === session.id).messages;
  assert.deepEqual(messages.map(row => row.role), ['user', 'assistant']);
  assert.equal(messages[0].content, message);
  assert.equal(saved.chatRequests[options.requestId].messageId, messages[1].id);
  assert.equal(saved.balanceSnapshots.length, before + 1);
});

test('private credential and password entries use local parsing when a remote model is configured', async () => {
  const result = await chat('新增应用账号：隔离示例，账号：test-user，密码：example-only', undefined, {
    statusProvider: online,
    generate: async () => assert.fail('private text reached the model'),
  });
  assert.equal(result.provider, 'offline');
  assert.equal(result.actions.length, 1);
  const credential = await chat('新增证件：资格证，号码：DEMO-ONLY', undefined, {
    statusProvider: online,
    generate: async () => assert.fail('credential data reached the model'),
  });
  assert.equal(credential.actions[0].entity, 'credentials');
});

test('model analysis validates its citations and never writes business data', async () => {
  const before = fs.readFileSync(path.join(dir, 'db.json'), 'utf8');
  const response = { summary: '有记录可用', limitation: '只计算已登记数据', nextStep: '回看预算分类', evidenceIds: ['cashflow'] };
  const report = await analyzeSection('finance', 'model', { generate: async (messages, options) => {
    const context = JSON.parse(messages[1].content);
    assert.deepEqual(Object.keys(context), ['label', 'period', 'facts']);
    assert.ok(options.jsonSchema.properties.evidenceIds.items.enum.includes('cashflow'));
    return { text: JSON.stringify(response), model: 'test-model' };
  } });
  assert.equal(report.source, 'model');
  assert.equal(report.model, 'test-model');
  assert.ok(report.facts.some(fact => fact.id === report.evidenceIds[0]));
  await assert.rejects(analyzeSection('finance', 'model', {
    generate: async () => ({ text: JSON.stringify({ ...response, evidenceIds: ['invented'] }) }),
  }), /未知统计项/);
  flush();
  assert.equal(fs.readFileSync(path.join(dir, 'db.json'), 'utf8'), before);
});

test('model question context is limited to matching boards and can follow a short follow-up', async () => {
  const hello = await chat('你好，你会做什么？', undefined, {
    statusProvider: online,
    generate: async messages => {
      assert.doesNotMatch(messages[0].content, /相关记录|可选目标/);
      return '可以查询、分析和记录。';
    },
  });
  assert.equal(hello.reply, '可以查询、分析和记录。');
  const session = createChat();
  const initial = await chat('本月预算是多少？', session.id, {
    statusProvider: online,
    generate: async messages => {
      assert.match(messages[0].content, /本月日常消费|日常预算/);
      assert.doesNotMatch(messages[0].content, /累计产出|目标进展/);
      return '可以查看本月预算。';
    },
  });
  assert.equal(initial.reply, '可以查看本月预算。');
  const followUp = await chat('那还剩多少？', session.id, {
    statusProvider: online,
    generate: async messages => {
      assert.match(messages[0].content, /日常预算/);
      return '以当前预算统计为准。';
    },
  });
  assert.equal(followUp.reply, '以当前预算统计为准。');
});

test('clear same-board and mixed records never shrink to the model’s partial list', async () => {
  let modelCalls = 0;
  const connected = {
    statusProvider: online,
    generate: async () => {
      modelCalls++;
      return '{"type":"add_balance","data":{"account":"日常消费","balance":35}}';
    },
  };
  const finances = await chat('2020-03-06 储蓄余额1357元，日常消费余额2468元', createChat().id, connected);
  assert.deepEqual(finances.actions.map(action => action.record.balance), [1357, 2468]);
  const mixed = await chat('2020-03-07 帮我记录更新余额：日常消费2468元，今天体重63kg', createChat().id, connected);
  assert.deepEqual(mixed.actions.map(action => action.type), ['add_balance', 'add_body_metric']);
  assert.equal(mixed.actions[0].record.balance, 2468);
  assert.equal(mixed.actions[1].record.weight, 63);
  assert.equal(modelCalls, 0);
  assert.match(mixed.reply, /2468[\s\S]*63/);
  const persisted = JSON.parse(fs.readFileSync(path.join(dir, 'db.json'), 'utf8'));
  assert.ok(persisted.balanceSnapshots.some(row => row.id === mixed.actions[0].record.id));
  assert.ok(persisted.bodyMetrics.some(row => row.id === mixed.actions[1].record.id));
});

test('partial recordings name unresolved clauses and keep dates and qualifiers with the correct record', async () => {
  const result = await chat('昨天更新余额：日常消费35.5元，今天更新余额：储蓄余额18元，晚饭没想好', createChat().id, { statusProvider: online });
  assert.deepEqual(result.actions.map(action => action.record.balance), [35.5, 18]);
  assert.notEqual(result.actions[0].record.date, result.actions[1].record.date);
  assert.equal(result.actions[0].record.accountId, getDb().accounts.find(account => account.bucket === 'daily').id);
  assert.equal(result.actions[1].record.accountId, getDb().accounts.find(account => account.bucket === 'savings').id);
  assert.match(result.reply, /未识别「晚饭没想好」，可单独补录/);
  const training = parseOfflineActions('今天练背部24kg，3组10次；更新余额：日常消费45元和体重61kg');
  assert.deepEqual(training.map(action => action.type), ['add_workout', 'add_balance', 'add_body_metric']);
  assert.equal(training[0].data.sets, 3);
  assert.equal(training[0].data.reps, 10);
  assert.equal(training[1].data.balance, 45);
  const media = parseOfflineActions('读完《春，夏》，评分4分');
  assert.equal(media[0].data.title, '春，夏');
  assert.equal(media[0].data.rating, 4);
  const subscription = parseOfflineActions('新增订阅：示例云盘，费用99元，到期日期 2027-01-01');
  assert.equal(subscription[0].data.amount, 99);
  assert.equal(subscription[0].data.expireDate, '2027-01-01');
  const partial = await chat('帮我记录更新余额：日常消费45元，晚饭没想好', createChat().id, { statusProvider: online });
  assert.deepEqual(partial.actions.map(action => action.record.balance), [45]);
  assert.match(partial.reply, /未识别「晚饭没想好」/);
});

test('career goal analysis uses persisted status and accepts only strategies for that status', async () => {
  const goal = { id: 'analysis-goal', title: '交付用户手册', progress: 30, status: '进行中', detail: '请两位同事试用' };
  getDb().careerGoals.push(goal);
  try {
    let calls = 0;
    const result = await analyzeSection('career-goal', 'model', {
      subjectId: goal.id,
      generate: async (messages, options) => {
        const { strategies } = JSON.parse(messages[1].content);
        assert.deepEqual(options.jsonSchema.properties.strategy.enum, Object.keys(strategies));
        calls++;
        const strategy = calls === 1 ? 'review' : 'feedback';
        return {
          model: 'test',
          text: JSON.stringify({ strategy, evidenceIds: ['scope'], summary: '用户手册已交付。' }),
        };
      },
    });
    assert.equal(calls, 2);
    assert.match(result.summary, /进行中.*30%/);
    assert.doesNotMatch(result.summary, /已交付/);
    assert.match(result.nextStep, /试用/);
    assert.ok(result.evidenceIds.includes('progress'));
  } finally {
    getDb().careerGoals = getDb().careerGoals.filter(row => row !== goal);
  }
});

test('an analysis that keeps inventing a statistic is rejected', async () => {
  await assert.rejects(analyzeSection('finance', 'model', {
    generate: async () => ({
      text: JSON.stringify({
        summary: '本月支出 ¥98,765,432。', limitation: '仅按已登记记录。', nextStep: '复核预算。', evidenceIds: ['cashflow'],
      }),
    }),
  }), /统计资料中不存在的数字/);
});

test('ambiguous corrections, negative amounts and ranges cannot create or modify money records', async () => {
  const db = getDb();
  const previous = db.transactions;
  const previousLedger = { balanceSnapshots: db.balanceSnapshots, transfers: db.transfers };
  const date = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  db.transactions = [
    { id: 'meal-a', date, type: 'expense', category: '餐饮', amount: 35, note: '测试午餐甲', accountId: db.accounts[0].id },
    { id: 'meal-b', date, type: 'expense', category: '餐饮', amount: 35, note: '测试午餐乙', accountId: db.accounts[0].id },
  ];
  db.balanceSnapshots = [];
  db.transfers = [];
  try {
    const balanceModel = { statusProvider: online, generate: async () => JSON.stringify({ type: 'add_balance', data: { account: '日常消费', balance: 38 } }) };
    for (const text of ['帮我把日常消费余额35元更正为38元', '日常消费余额大概35到40元', '日常消费余额-35元', '把今天的日常消费余额改成38元']) {
      const result = await chat(text, createChat().id, balanceModel);
      assert.equal(result.actions.length, 0, text);
    }
    const badAdd = executeBatch([{ type: 'add_balance', data: { account: '日常消费', balance: 99 } }], '帮我把日常消费余额35元更正为38元');
    assert.equal(badAdd.results.length, 0);
    assert.match(badAdd.errors[0], /未新增记录/);
    const badRange = executeBatch([{ type: 'add_transfer', data: { amount: 99 } }], '从储蓄转入日常35到40元');
    assert.equal(badRange.results.length, 0);
    assert.match(badRange.errors[0], /金额不明确/);
    assert.equal(db.balanceSnapshots.length, 0);
    assert.equal(db.transfers.length, 0);
    for (const text of ['帮我把午餐35元更正为38元', '午餐大概35到40元', '午餐-35元', '把今天的午餐改成38元']) {
      const result = await chat(text, createChat().id, {
        statusProvider: online,
        generate: async () => JSON.stringify({ type: 'add_transaction', data: { amount: 38 } }),
      });
      assert.equal(result.actions.length, 0, text);
    }
    const bad = executeBatch([{ type: 'update_transaction', data: { id: 'meal-a', amount: 38 } }], '修改今天的午餐金额');
    assert.equal(bad.results.length, 0);
    assert.match(bad.errors[0], /唯一识别/);
    const mismatch = executeBatch([{ type: 'update_transaction', data: { id: 'meal-b', amount: 38 } }], '修改测试午餐甲的金额');
    assert.equal(mismatch.results.length, 0);
    assert.match(mismatch.errors[0], /不一致/);
    const corrected = await chat('把测试午餐甲35元更正为38元', createChat().id, { statusProvider: offline });
    assert.equal(corrected.actions[0].record.id, 'meal-a');
    assert.deepEqual(db.transactions.map(row => row.amount), [38, 35]);
    const mixed = await chat('日常消费余额35到40元，从储蓄转入日常18元', createChat().id, { statusProvider: offline });
    assert.deepEqual(mixed.actions.map(action => action.type), ['add_transfer']);
    assert.equal(mixed.actions[0].record.amount, 18);
    assert.match(mixed.reply, /未识别/);
  } finally {
    db.transactions = previous;
    Object.assign(db, previousLedger);
    save();
  }
});

test('offline historical finance, workouts and missing measurements use actual records', async () => {
  const { todayISO } = await import('../server/store.js');
  const { shiftDate } = await import('../server/lib/dates.js');
  const db = getDb();
  const saved = { balanceSnapshots: db.balanceSnapshots, transfers: db.transfers, workouts: db.workouts, bodyMetrics: db.bodyMetrics, profile: db.profile };
  const date = todayISO();
  const currentMonth = date.slice(0, 7);
  const lastMonth = shiftDate(currentMonth + '-01', -1).slice(0, 7);
  const lastEnd = shiftDate(currentMonth + '-01', -1);
  const daily = db.accounts.find(account => account.bucket === 'daily');
  db.balanceSnapshots = [
    { id: 'bal-hist-1', accountId: daily.id, date: lastMonth + '-01', balance: 1000, note: '' },
    { id: 'bal-hist-2', accountId: daily.id, date: lastEnd, balance: 930, note: '' },
  ];
  db.transfers = [
    { id: 'trf-hist-1', date: lastMonth + '-10', amount: 100, note: '' },
  ];
  db.workouts = [{ id: 'sample-training', date, part: '背部', exercise: '示例动作', sets: 1, reps: 1 }];
  db.profile = {};
  db.bodyMetrics = [];
  try {
    const historical = await chat('上个月一共花了多少', createChat().id, {
      statusProvider: online,
      generate: async () => '本月花了200元',
    });
    assert.match(historical.reply, new RegExp(lastMonth + ' 日常消费 ¥170，储蓄转入 ¥100'));
    assert.doesNotMatch(historical.reply, /本月花了200元/);
    const training = await chat('我的健身频率怎么样？', createChat().id, { statusProvider: offline });
    assert.match(training.reply, /背部 1 天/);
    assert.doesNotMatch(training.reply, /undefined/);
    const body = await chat('我的身材评价如何？', createChat().id, { statusProvider: offline });
    assert.match(body.reply, /还没有身体测量记录/);
    assert.doesNotMatch(body.reply, /0 kg|一条/);
  } finally {
    Object.assign(db, saved);
    save();
  }
});

test('finance analysis rejects real amounts attached to the wrong metrics', async () => {
  const { financeOverview } = await import('../server/services/finance.js');
  const overview = financeOverview();
  const { daily: dailyBudget, dailySpent } = overview.budget;
  assert.equal(overview.current.hasData, true);
  assert.notEqual(dailyBudget, dailySpent);
  const wrong = [overview.budget.rent, overview.totals.assets, overview.totals.longTerm, overview.totals.dailyBalance]
    .find(value => value !== dailySpent && value !== dailyBudget);
  assert.ok(wrong !== undefined);
  const generate = summary => async () => ({
    model: 'test',
    text: JSON.stringify({ summary, limitation: '仅依据余额台账统计。', nextStep: '核对余额快照与转入记录。', evidenceIds: ['cashflow'] }),
  });
  for (const summary of [
    `本月日常消费${dailyBudget}元。`,
    `本月日常预算${dailySpent}元。`,
    `本月日常消费为人民币${wrong}元。`,
  ]) {
    await assert.rejects(analyzeSection('finance', 'model', { generate: generate(summary) }), /与账目统计不一致/);
  }
  const result = await analyzeSection('finance', 'model', { generate: generate(`本月日常消费${dailySpent}元，日常预算${dailyBudget}元。`) });
  assert.match(result.summary, new RegExp(String(dailySpent).replace('.', '\\.')));
});

test('a model edit cannot add an unrequested amount to a requested note change', async () => {
  const db = getDb();
  const previous = db.transactions;
  db.transactions = [{ id: 'sample-meal', date: '2026-04-01', amount: 100, type: 'expense', category: '餐饮', note: '测试午餐甲', accountId: db.accounts[0].id }];
  try {
    const write = (patch, target = '测试午餐甲') => chat('修改' + target + '的备注为已核对', createChat().id, {
      statusProvider: online,
      generate: async () => JSON.stringify({ type: 'update_transaction', data: { id: 'sample-meal', ...patch } }),
    });
    const maliciousExtra = await write({ note: '已核对', amount: 990 });
    assert.equal(maliciousExtra.actions.length, 0);
    assert.equal(db.transactions[0].amount, 100);
    assert.equal(db.transactions[0].note, '测试午餐甲');
    const corrected = await write({ note: '已核对' });
    assert.equal(corrected.actions[0]?.record.note, '已核对');
    assert.equal(db.transactions[0].amount, 100);
  } finally {
    db.transactions = previous;
  }
});

test('financial input separates people, plans, account qualifiers and adjacent records', async () => {
  const db = getDb();
  const account = { id: 'sample-reserve', name: '复测备用账户', bucket: 'savings', openingBalance: 100 };
  const previous = { balanceSnapshots: db.balanceSnapshots, transfers: db.transfers };
  db.accounts.push(account);
  db.balanceSnapshots = [];
  db.transfers = [];
  try {
    const ask = message => chat(message, createChat().id, { statusProvider: offline });
    for (const text of ['明天午餐预算35元', '计划更新余额到5000元', '2个人午餐吃了36元']) {
      const result = await ask(text);
      assert.equal(result.actions.length, 0, text);
    }
    assert.equal(db.balanceSnapshots.length, 0);
    assert.equal(db.transfers.length, 0);
    const named = await ask('更新余额：复测备用账户余额2468元');
    assert.equal(named.actions[0]?.type, 'add_balance');
    assert.equal(named.actions[0]?.record.accountId, account.id);
    assert.equal(named.actions[0]?.record.balance, 2468);
    const packed = await ask('更新余额：日常消费2468元，从储蓄转入日常1357元');
    assert.deepEqual(packed.actions.map(action => [action.type, action.record.balance ?? action.record.amount]),
      [['add_balance', 2468], ['add_transfer', 1357]]);
    const adjacent = await ask('更新余额：日常消费2500元从储蓄转入日常1500元');
    assert.deepEqual(adjacent.actions.map(action => action.type), ['add_balance', 'add_transfer']);
  } finally {
    db.accounts = db.accounts.filter(row => row !== account);
    Object.assign(db, previous);
    save();
  }
});

test('finance ranges cover both months and currency words do not bypass amount binding', async () => {
  const { todayISO } = await import('../server/store.js');
  const { shiftDate } = await import('../server/lib/dates.js');
  const db = getDb();
  const previous = { balanceSnapshots: db.balanceSnapshots, transfers: db.transfers };
  const currentMonth = todayISO().slice(0, 7);
  const lastMonth = shiftDate(currentMonth + '-01', -1).slice(0, 7);
  const twoMonthsAgo = shiftDate(lastMonth + '-01', -1).slice(0, 7);
  const lastEnd = shiftDate(currentMonth + '-01', -1);
  const earlierEnd = shiftDate(lastMonth + '-01', -1);
  const daily = db.accounts.find(account => account.bucket === 'daily');
  db.balanceSnapshots = [
    { id: 'bal-range-1', accountId: daily.id, date: twoMonthsAgo + '-01', balance: 1000, note: '' },
    { id: 'bal-range-2', accountId: daily.id, date: earlierEnd, balance: 930, note: '' },
    { id: 'bal-range-3', accountId: daily.id, date: lastMonth + '-01', balance: 930, note: '' },
    { id: 'bal-range-4', accountId: daily.id, date: lastEnd, balance: 830, note: '' },
  ];
  db.transfers = [
    { id: 'trf-range-1', date: twoMonthsAgo + '-10', amount: 100, note: '' },
    { id: 'trf-range-2', date: lastMonth + '-10', amount: 200, note: '' },
  ];
  try {
    const result = await chat(twoMonthsAgo + ' 到 ' + lastMonth + ' 合计支出多少？', createChat().id, { statusProvider: offline });
    assert.match(result.reply, new RegExp(twoMonthsAgo + ' 至 ' + lastMonth));
    assert.match(result.reply, /日常消费 ¥470，储蓄转入 ¥300/);
    const monthly = await chat(lastMonth + ' 的日常消费是多少？', createChat().id, { statusProvider: offline });
    assert.match(monthly.reply, new RegExp(lastMonth + ' 日常消费 ¥300，储蓄转入 ¥200'));
    const { financeOverview } = await import('../server/services/finance.js');
    const { assets, dailySpent } = financeOverview().totals;
    assert.notEqual(assets, dailySpent);
    await assert.rejects(analyzeSection('finance', 'model', {
      generate: async () => ({ model: 'test', text: JSON.stringify({
        summary: `本月日常消费为人民币${assets}元。`, limitation: '仅根据已登记余额台账。', nextStep: '复核余额快照。', evidenceIds: ['cashflow'],
      }) }),
    }), /与账目统计不一致/);
  } finally {
    Object.assign(db, previous);
    save();
  }
});

test('concurrent retries of the same model turn share one inference and one record', async () => {
  const { randomUUID } = await import('node:crypto');
  const session = createChat();
  const requestId = randomUUID();
  const before = getDb().careerExperiences.length;
  let calls = 0;
  const options = { requestId, statusProvider: online, generate: async () => {
    calls++;
    return JSON.stringify({ type: 'add_career_experience', data: { company: '重试并发示例', role: '工程师' } });
  } };
  const text = '新增工作经历：重试并发示例，职位：工程师';
  const [first, same] = await Promise.all([chat(text, session.id, options), chat(text, session.id, options)]);
  assert.equal(calls, 1);
  assert.equal(first.actions[0].record.id, same.actions[0].record.id);
  assert.equal(getDb().careerExperiences.length, before + 1);
  await assert.rejects(chat('新增工作经历：其它内容', session.id, options), /已用于另一条消息/);
});

test('multiple balance records keep account qualifiers and legacy charges never silently default accounts', () => {
  const db = getDb();
  const accounts = [
    { id: 'test-shared-account', name: '示例储蓄账户', bucket: 'savings', openingBalance: 1000 },
    { id: 'test-transit-account', name: '示例公交账户', bucket: 'savings', openingBalance: 500 },
  ];
  db.accounts.push(...accounts);
  try {
    const result = parseOfflineActions('更新余额：示例储蓄账户余额2468元，示例公交账户余额2800元');
    assert.deepEqual(result.map(action => [action.type, action.data.balance, action.data.accountId]),
      [['add_balance', 2468, accounts[0].id], ['add_balance', 2800, accounts[1].id]]);
    const combined = parseOfflineActions('从储蓄转入日常1357元，更新余额：日常消费余额2468元');
    assert.deepEqual(combined.map(action => action.type), ['add_transfer', 'add_balance']);
    for (const text of [
      '午餐35元，打车18元，都从示例储蓄账户扣',
      '午餐35元，打车18元，从示例储蓄账户扣',
      '午餐35元，从示例公交账户扣，打车18元，统一从示例储蓄账户扣',
    ]) {
      assert.equal(parseOfflineActions(text).length, 0, text);
      const answer = executeBatch([{ type: 'add_transaction', data: { amount: 35 } }], text);
      assert.equal(answer.results.length, 0, text);
      assert.match(answer.errors[0], /未使用默认账户/);
    }
  } finally {
    db.accounts = db.accounts.filter(account => !accounts.includes(account));
  }
});

test('foreign-currency amounts require a confirmed RMB amount even when a model proposes a yuan write', async () => {
  const model = { statusProvider: online, generate: async () => '{"type":"add_balance","data":{"account":"日常消费","balance":10}}' };
  for (const text of ['更新余额：日常消费10美元', '更新余额：日常消费 USD 10', '从储蓄转入日常 €10']) {
    const before = getDb().balanceSnapshots.length + getDb().transfers.length;
    const result = await chat(text, createChat().id, model);
    assert.equal(result.actions.length, 0, text);
    assert.match(result.reply, /人民币/);
    assert.equal(getDb().balanceSnapshots.length + getDb().transfers.length, before, text);
  }
  const mixed = await chat('更新余额：日常消费10美元，从储蓄转入日常18元', createChat().id, model);
  assert.deepEqual(mixed.actions.map(action => [action.type, action.record.amount]), [['add_transfer', 18]]);
  assert.match(mixed.reply, /请单独提供确认后的人民币金额/);
  const titled = parseOfflineActions('读完《美元》，评分4分');
  assert.equal(titled[0]?.data.title, '美元');
});

test('historical category queries are refused and monthly spending totals use balance ledgers', async () => {
  const db = getDb();
  const before = { balanceSnapshots: db.balanceSnapshots, transfers: db.transfers };
  const daily = db.accounts.find(account => account.bucket === 'daily');
  db.balanceSnapshots = [
    { id: 'bal-cat-1', accountId: daily.id, date: '2026-03-01', balance: 1000, note: '' },
    { id: 'bal-cat-2', accountId: daily.id, date: '2026-03-31', balance: 945, note: '' },
    { id: 'bal-cat-3', accountId: daily.id, date: '2026-04-01', balance: 1000, note: '' },
    { id: 'bal-cat-4', accountId: daily.id, date: '2026-04-30', balance: 988, note: '' },
  ];
  db.transfers = [];
  try {
    const ask = text => chat(text, createChat().id, { statusProvider: offline });
    assert.match((await ask('2026-03 的餐饮支出是多少？')).reply, /不区分消费分类/);
    assert.match((await ask('2026-03 的餐饮和交通支出各是多少？')).reply, /不区分消费分类/);
    assert.match((await ask('2026-03 的日常消费是多少？')).reply, /2026-03 日常消费 ¥55，储蓄转入 ¥0/);
    assert.match((await ask('2026-03 到 2026-04 的日常消费是多少？')).reply, /2026-03 至 2026-04 日常消费 ¥67，储蓄转入 ¥0/);
  } finally {
    Object.assign(db, before);
    save();
  }
});
