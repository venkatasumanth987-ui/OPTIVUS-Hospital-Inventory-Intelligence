// Run with Node 24. All outbound requests are intercepted.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readdirSync,readFileSync} from 'node:fs';
import worker from '../worker/index.mjs';

const db=new DatabaseSync(':memory:');
for(const file of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort()){
  db.exec(readFileSync('drizzle/'+file,'utf8'));
}
const env={DB:{prepare:q=>({bind:(...args)=>({
  run:()=>({meta:db.prepare(q).run(...args)}),
  first:()=>db.prepare(q).get(...args)
})})}};
let mode, sends=0, tokens=0;
globalThis.fetch=async (url,options)=>{
  if(url.endsWith('/token')){
    tokens++;
    assert.equal(options.body.get('refresh_token'),'fake');
    if(mode==='grant')return Response.json({error:'invalid_grant'},{status:400});
    return Response.json({access_token:'fake'});
  }
  sends++;
  if(mode==='timeout')throw new DOMException('timeout','TimeoutError');
  if(mode==='malformed')return Response.json({});
  if(mode==='reject')return Response.json({},{status:403});
  if(mode==='server')return Response.json({},{status:500});
  return Response.json({id:'confirmed'});
};
let id=crypto.randomUUID();
async function check(scenario,status,state){
  mode=scenario;
  const response=await worker.fetch(new Request('http://localhost/api/demo-requests',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({id,name:'Test',designation:'Test',hospital:'Test',
      email:'test@example.invalid',phone:'123456789',message:'Test'})
  }),env);
  assert.equal(response.status,status,scenario);
  assert.equal(db.prepare('SELECT smtp_state FROM demo_enquiries WHERE id=?').get(id).smtp_state,state);
}
await check('missing',503,'ready');
assert.equal(tokens,0);
Object.assign(env,{GOOGLE_CLIENT_ID:'fake',GOOGLE_CLIENT_SECRET:'fake',
  GMAIL_REFRESH_TOKEN:' fake ',GMAIL_SENDER_EMAIL:'test@example.invalid'});
await check('grant',503,'ready');
assert.equal(sends,0);
await check('reject',503,'ready');
await check('success',201,'sent');
await check('duplicate',200,'sent');
assert.equal(sends,2);
for(const scenario of ['timeout','malformed','server']){
  id=crypto.randomUUID();
  const before=sends;
  await check(scenario,503,'uncertain');
  await check('retry',503,'uncertain');
  assert.equal(sends,before+1);
}
db.prepare("UPDATE demo_enquiries SET smtp_state='sending',sending_at=CURRENT_TIMESTAMP WHERE id=?").run(id);
await check('active',503,'sending');
db.prepare("UPDATE demo_enquiries SET sending_at=datetime('now','-6 minutes') WHERE id=?").run(id);
await check('stale',503,'uncertain');
assert.equal(sends,5);
console.log('Gmail Worker tests passed');
