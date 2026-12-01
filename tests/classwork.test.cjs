const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
const {pathToFileURL}=require('node:url');
const crypto=require('node:crypto');
const root=path.join(__dirname,'..');
const validation=import(pathToFileURL(path.join(root,'lib/classwork.ts')).href);
const ids={post:'11111111-1111-4111-8111-111111111111',teacher:'22222222-2222-4222-8222-222222222222',student:'33333333-3333-4333-8333-333333333333',file:'44444444-4444-4444-8444-444444444444'};
const post=()=>({assignment_id:ids.teacher,kind:'assignment',title:'Assembly checklist',instructions:'Explain your sequence.',topic:'CSS',state:'published',due_at:'2026-12-02T09:00:00+08:00',published_at:null,max_score:20,resources:[],questions:[]});
function load(relative,scope,names){
 const source=fs.readFileSync(path.join(root,relative),'utf8').replace(/^import .*;\r?$/gm,'');
 const code=stripTypeScriptTypes(source,{mode:'transform'}).replace(/^export /gm,'');
 const mod={exports:{}};vm.runInNewContext(code+'\nmodule.exports={'+names.join(',')+'}',{...scope,module:mod,exports:mod.exports});return mod.exports;
}
test('classwork validates publishing, quiz keys and safe external materials',async()=>{
 const m=await validation;
 assert.equal(m.validatePost(post()).title,'Assembly checklist');
 for(const changes of [{assignment_id:ids.student+'invalid'},{state:'anything'},{title:''},{max_score:-1},{max_score:true},{resources:[{name:'unsafe',url:'javascript:alert(1)'}]}])assert.throws(()=>m.validatePost({...post(),...changes}));
 const quiz={...post(),kind:'quiz',questions:[{type:'multiple_choice',prompt:'First safety step?',points:3,options:['Power off','Open the case'],correct_index:0}]};
 assert.equal(m.validatePost(quiz).max_score,3);
 for(const key of [-1,2,0.5,true])assert.throws(()=>m.validatePost({...quiz,questions:[{...quiz.questions[0],correct_index:key}]}));
 assert.throws(()=>m.validatePost({...quiz,questions:[]}),/question/);
});
test('Drive links cannot change API hosts or refer to folders',async()=>{
 const m=await validation;
 assert.equal(m.driveFileId('https://docs.google.com/document/d/abcdefghijklm123/edit'),'abcdefghijklm123');
 assert.equal(m.driveFileId('https://drive.google.com/open?id=abcdefghijklm123'),'abcdefghijklm123');
 for(const x of ['https://drive.google.com.evil.test/file/d/abcdefghijklm123/view','http://drive.google.com/file/d/abcdefghijklm123','https://user:password@drive.google.com/file/d/abcdefghijklm123','https://drive.google.com/drive/folders/abcdefghijklm123','https://127.0.0.1/anything'])assert.throws(()=>m.driveFileId(x));
});
test('teacher Drive resources preserve sharing URLs and coexist with existing learning links', async () => {
 const m = await validation;
 const urls = [
  'https://drive.google.com/file/d/abcdefghijklm123/view?resourcekey=0-sample',
  'https://docs.google.com/spreadsheets/d/abcdefghijklm123/edit#gid=42',
  'https://drive.google.com/open?id=abcdefghijklm123',
 ];
 const resources = [{name:'Existing video',url:'https://example.com/lesson'}, ...urls.map(url => ({name:'Drive file',url:m.driveResourceUrl(url)}))];
 assert.deepEqual(m.validatePost({...post(),resources}).resources, resources);
 for (const url of [
  'abcdefghijklm123',
  'https://drive.google.com.evil.test/file/d/abcdefghijklm123/view',
  'https://drive.google.com/drive/folders/abcdefghijklm123',
  'https://drive.google.com:8443/file/d/abcdefghijklm123/view',
  'https://docs.google.com/anything/d/abcdefghijklm123',
 ]) assert.throws(() => m.driveResourceUrl(url));
});
test('Philippine deadlines are stable across device timezones',async()=>{
 const m=await validation;
 assert.equal(m.manilaInstant('2026-12-02T09:30'),'2026-12-02T01:30:00.000Z');
 assert.equal(m.manilaInput('2026-12-02T01:30:00.000Z'),'2026-12-02T09:30');
 const p={kind:'assignment',due_at:'2026-12-02T01:30:00.000Z'};
 assert.equal(m.workStatus(p,null,Date.parse('2026-12-02T01:31:00Z')),'Missing');
 assert.equal(m.workStatus(p,{status:'turned_in',submitted_at:'2026-12-02T01:31:00Z'}),'Turned in late');
 assert.equal(m.workStatus(p,{status:'returned'}),'Returned');
});
test('student responses discard forged grade and identity fields',async()=>{
 const m=await validation,d=m.validateResponse({post_id:ids.post,response:'My response',answers:{0:0,1:'Explanation'},attachment_ids:[ids.file],score:100,student_id:ids.teacher,verified_at:new Date().toISOString()});
 assert.equal(d.response,'My response');assert.ok(!('score'in d));assert.ok(!('student_id'in d));assert.ok(!('verified_at'in d));
 assert.throws(()=>m.validateResponse({post_id:ids.post,answers:{'__proto__':'x'},attachment_ids:[ids.file,ids.file]}));
});
test('Google token encryption binds ciphertext to one user and rejects tampering',async()=>{
 const mod=load('lib/classwork-google-crypto.ts',{...crypto,Buffer,process:{env:{GOOGLE_DRIVE_TOKEN_KEY:Buffer.alloc(32,19).toString('base64')}}},['seal','unseal','hash','challenge','nonce']);
 const sealed=mod.seal({refresh_token:'test-refresh'},'google:'+ids.student);
 assert.equal(mod.unseal(sealed,'google:'+ids.student).refresh_token,'test-refresh');
 assert.throws(()=>mod.unseal(sealed,'google:'+ids.teacher));
 const parts=sealed.split('.');parts[2]=Buffer.alloc(16).toString('base64url');assert.throws(()=>mod.unseal(parts.join('.'),'google:'+ids.student));
 assert.equal(mod.nonce().length,43);assert.equal(mod.hash('same').length,64);assert.notEqual(mod.nonce(),mod.nonce());
});
async function route(role='student'){
 const m=await validation,calls=[],profile={id:role==='student'?ids.student:ids.teacher,role};
 class LearningError extends Error{constructor(message,status=400){super(message);this.status=status;}}
 const scope={...m,LearningError,learningIdentity:async()=>({token:'test-session',profile}),learningBody:r=>r.json(),
  learningJson:(b,status=200)=>Response.json(b,{status,headers:{'Cache-Control':'private, no-store'}}),learningFailure:e=>Response.json({error:e.message},{status:e.status??400}),
  classworkOrigin:r=>{if(r.headers.get('Origin')!=='https://portal.test')throw new LearningError('origin',403);},
  classworkRpc:async(action,data,token)=>{calls.push({action,data,token});return {posts:[],classes:[],my_submissions:[]};},
  googleReady:()=>false,verifyAttachments:async(...args)=>calls.push({verify:args})};
 const mod=load('app/api/classwork/route.ts',scope,['GET','POST']);
 const request=(body,origin='https://portal.test')=>{const r=new Request('https://portal.test/api/classwork',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});r.nextUrl=new URL(r.url);return r;};
 return {...mod,calls,request};
}
test('learner API cannot post assignments or return grades',async()=>{
 const r=await route();
 assert.equal((await r.POST(r.request({action:'save_post',post:post()}))).status,403);
 assert.equal((await r.POST(r.request({action:'return',post_id:ids.post,student_id:ids.student,score:20}))).status,403);
 assert.equal(r.calls.length,0);
});
test('submission API verifies attachments before handing off the state transition',async()=>{
 const r=await route();const result=await r.POST(r.request({action:'submit',post_id:ids.post,response:'Finished',answers:{},attachment_ids:[ids.file],score:100}));
 assert.equal(result.status,200);assert.equal(r.calls.length,2);assert.ok(r.calls[0].verify);assert.equal(r.calls[1].action,'submit');assert.ok(!('score'in r.calls[1].data));
 const rejected=await r.POST(r.request({action:'submit',post_id:ids.post,response:'Forged cross-site request'},'https://evil.test'));assert.equal(rejected.status,403);
});
test('Drive sharing preserves existing teacher access and never creates public permissions',async()=>{
 const calls=[];class LearningError extends Error{};
 const scope={LearningError,URLSearchParams,AbortSignal,Date,process:{env:{}},googleBackend:async()=>{},driveFileId:x=>x,challenge:x=>x,hash:x=>x,nonce:()=>'',seal:x=>x,unseal:x=>x,
  fetch:async(url,init={})=>{calls.push({url,init});if(url.includes('/permissions?'))return Response.json(init.method==='POST'?{id:'new-permission',role:'reader',emailAddress:JSON.parse(init.body).emailAddress}:{permissions:[{id:'existing-editor',type:'user',role:'writer',emailAddress:'teacher@deped.gov.ph'}]});return Response.json({name:'Student work.pdf',mimeType:'application/pdf',ownedByMe:true,capabilities:{canShare:true}});}};
 const m=load('lib/classwork-google.ts',scope,['shareFile']);
 const f=await m.shareFile('abcdefghijklm123','access',['teacher@deped.gov.ph','coteacher@deped.gov.ph']);
 const writes=calls.filter(c=>c.init.method==='POST');assert.equal(writes.length,1);assert.equal(JSON.parse(writes[0].init.body).type,'user');assert.equal(JSON.parse(writes[0].init.body).role,'reader');assert.equal(JSON.parse(writes[0].init.body).emailAddress,'coteacher@deped.gov.ph');assert.equal(f.verified_emails.length,2);assert.ok(writes[0].url.includes('sendNotificationEmail=false'));
});
test('Drive failures cannot be recorded as verified attachments',async()=>{
 class LearningError extends Error{};
 const scope={LearningError,URLSearchParams,AbortSignal,Date,process:{env:{}},googleBackend:async()=>{},driveFileId:x=>x,challenge:x=>x,hash:x=>x,nonce:()=>'',seal:x=>x,unseal:x=>x,
  fetch:async url=>url.includes('/permissions?')?Response.json({error:{errors:[{reason:'domainPolicy'}]}},{status:403}):Response.json({name:'Work',ownedByMe:true,mimeType:'application/pdf',capabilities:{canShare:true}})};
 const m=load('lib/classwork-google.ts',scope,['shareFile']);await assert.rejects(()=>m.shareFile('abcdefghijklm123','access',['teacher@deped.gov.ph']),/policy|Google could not/);
 scope.fetch=async()=>Response.json({name:'Someone else’s file',ownedByMe:false,mimeType:'application/pdf'});
 const other=load('lib/classwork-google.ts',scope,['shareFile']);await assert.rejects(()=>other.shareFile('abcdefghijklm123','access',['teacher@deped.gov.ph']),/own/);
});
test('Google Picker requests only selected files and never puts secrets in its URL',async()=>{
 const calls=[];class LearningError extends Error{};
 const scope={LearningError,URLSearchParams,URL,Date,process:{env:{GOOGLE_DRIVE_CLIENT_ID:'test-client-id',GOOGLE_DRIVE_CLIENT_SECRET:'test-client-secret',GOOGLE_DRIVE_TOKEN_KEY:'test-key',CLASSWORK_SERVER_KEY:'test-capability'}},
  googleBackend:async(action,data)=>{calls.push({action,data});return {ok:true};},driveFileId:x=>'abcdefghijklm123',nonce:()=> 'a'.repeat(43),challenge:x=>'test-pkce-challenge',hash:x=>'state-hash',seal:()=> 'encrypted-verifier',unseal:x=>x};
 const m=load('lib/classwork-google.ts',scope,['startPicker']),d=await m.startPicker(ids.student,ids.post,'https://drive.google.com/file/d/abcdefghijklm123/view'),u=new URL(d.url);
 assert.equal(u.searchParams.get('scope'),'https://www.googleapis.com/auth/drive.file');assert.equal(u.searchParams.get('trigger_onepick'),'true');assert.equal(u.searchParams.get('code_challenge_method'),'S256');assert.equal(u.searchParams.get('file_ids'),'abcdefghijklm123');assert.ok(!d.url.includes('test-client-secret'));assert.ok(!d.url.includes('test-capability'));assert.equal(calls[0].data.user_id,ids.student);assert.equal(calls[0].data.encrypted_verifier,'encrypted-verifier');
});
test('OAuth callback binds state consumption to the same signed-in learner',async()=>{
 const calls=[];class LearningError extends Error{};
 const scope={LearningError,URLSearchParams,URL,Date,process:{env:{}},googleBackend:async(action,data)=>{calls.push({action,data});throw new LearningError('Wrong learner session');},driveFileId:x=>x,nonce:()=>'',challenge:x=>x,hash:x=>'state-hash',seal:x=>x,unseal:x=>x};
 const m=load('lib/classwork-google.ts',scope,['finishPicker']);
 await assert.rejects(()=>m.finishPicker(new URLSearchParams({state:'a'.repeat(43),code:'code',picked_file_ids:'abcdefghijklm123'}),ids.student),/Wrong learner/);
 assert.equal(calls.length,1);assert.equal(calls[0].action,'consume');assert.equal(calls[0].data.expected_user_id,ids.student);
});
