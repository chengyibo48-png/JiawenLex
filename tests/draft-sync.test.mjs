
import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {IDBFactory} from 'fake-indexeddb';
registerHooks({resolve(specifier,context,next){try{return next(specifier,context);}catch(error){if(specifier.startsWith('./')&&context.parentURL?.includes('/lib/')&&!specifier.endsWith('.ts'))return next(specifier+'.ts',context);throw error;}}});
const {syncPendingDrafts}=await import('../lib/draft-sync.ts');
const {saveLocalDraft,readLocalDraft,clearLocalDraft,archiveLocalDraft}=await import('../lib/offline-drafts.ts');
const {mockDraftSlot,mockDeviceCopies}=await import('../lib/mock-local-drafts.ts');
const {learningResumes}=await import('../lib/learning-resume.ts');
const client={auth:{getSession:async()=>({data:{session:{user:{id:'qa'},access_token:'local-fixture'}}})}};
async function fixture(work){globalThis.indexedDB=new IDBFactory();const previous=globalThis.fetch;const nav=Object.getOwnPropertyDescriptor(globalThis,'navigator');Object.defineProperty(globalThis,'navigator',{configurable:true,value:{onLine:true}});try{await work();}finally{globalThis.fetch=previous;if(nav)Object.defineProperty(globalThis,'navigator',nav);else delete globalThis.navigator;}}
test('Background synchronization skips active micro, reading and mock drafts and syncs writing task metadata',async()=>fixture(async()=>{
 await saveLocalDraft('qa','micro:builtin:rewrite-clarity','active',3);
 await saveLocalDraft('qa','practice:reading','answers',2);
 await saveLocalDraft('qa','mock:run','legacy mock',2);
 await saveLocalDraft('qa','mock:run:tab','tab mock',3);
 await saveLocalDraft('qa','writing','inactive',4,7,'writing-task');
 const requests=[];globalThis.fetch=async(url,options)=>{requests.push({url,...options});return new Response('{}',{status:200});};
 assert.equal(await syncPendingDrafts(client,'qa',()=> 'micro:builtin:rewrite-clarity'),true);
 assert.equal(requests.length,1);assert.equal(requests[0].url,'/api/drafts');assert.ok(requests[0].signal instanceof AbortSignal);
 assert.equal(JSON.parse(requests[0].body).materialRevision,7);
 assert.equal(JSON.parse(requests[0].body).studyTaskId,'writing-task');
 assert.equal(await readLocalDraft('qa','writing'),null);
 assert.equal((await readLocalDraft('qa','micro:builtin:rewrite-clarity')).body,'active');
 assert.equal((await readLocalDraft('qa','practice:reading')).body,'answers');
 assert.equal((await readLocalDraft('qa','mock:run')).body,'legacy mock');
 assert.equal((await readLocalDraft('qa','mock:run:tab')).body,'tab mock');
}));
test('Conflict responses retain encrypted drafts and later retry can succeed',async()=>fixture(async()=>{
 await saveLocalDraft('qa','micro:builtin:rewrite-clarity','original',2);
 globalThis.fetch=async()=>new Response('{}',{status:409});
 assert.equal(await syncPendingDrafts(client,'qa',()=>null),false);
 assert.equal((await readLocalDraft('qa','micro:builtin:rewrite-clarity')).body,'original');
 globalThis.fetch=async(url,options)=>{assert.equal(url,'/api/micro-sessions');return new Response('{}',{status:200});};
 assert.equal(await syncPendingDrafts(client,'qa',()=>null),true);
 assert.equal(await readLocalDraft('qa','micro:builtin:rewrite-clarity'),null);
}));
test('Network failure releases synchronization lock and preserves local content',async()=>fixture(async()=>{
 await saveLocalDraft('qa','writing','retained',1);
 globalThis.fetch=async()=>{throw new Error('offline');};
 assert.equal(await syncPendingDrafts(client,'qa',()=>null),false);
 assert.equal((await readLocalDraft('qa','writing')).body,'retained');
 globalThis.fetch=async()=>new Response('{}',{status:200});
 assert.equal(await syncPendingDrafts(client,'qa',()=>null),true);
}));

test('Same-device mock tabs preserve independent copies and the legacy journal',async()=>fixture(async()=>{
 const edit = answer => JSON.stringify({stage:2,version:3,answers:{q:answer},flags:[]});
 const a=mockDraftSlot('run','first'),b=mockDraftSlot('run','second');
 const savedA=await saveLocalDraft('qa',a,edit('first tab'),3);
 await saveLocalDraft('qa',b,edit('second tab'),3);
 const legacy=mockDraftSlot('run');
 await saveLocalDraft('qa',legacy,edit('legacy'),3);
 await archiveLocalDraft('qa',legacy);
 await clearLocalDraft('qa',legacy);
 await saveLocalDraft('other',a,edit('other member'),3);
 await saveLocalDraft('qa',mockDraftSlot('run-other','third'),edit('other run'),3);
 assert.deepEqual((await mockDeviceCopies('qa','run','reloaded')).map(c=>c.edit.answers.q).sort(),['first tab','legacy','second tab']);
 assert.deepEqual((await mockDeviceCopies('qa','run','first')).map(c=>c.edit.answers.q).sort(),['legacy','second tab']);
 await clearLocalDraft('qa',a,savedA.revision);
 assert.deepEqual((await mockDeviceCopies('qa','run','reloaded')).map(c=>c.edit.answers.q).sort(),['legacy','second tab']);
}));

test('Resume list keeps task attribution and shows new offline work over a submitted version',()=>{
 const material=(id,skill)=>({id,skill,owner_id:'qa',track:'academic',tags:[]});
 const task=(id,skill,material_id)=>({id,skill,material_id,owner_id:'qa',status:'todo'});
 const essay={id:'draft',owner_id:'qa',material_id:'writing',body:'Submitted',version:2,submitted_version:2,study_task_id:'A',updated_at:'2026-11-28T01:00:00Z'};
 const data={profile:{id:'qa',track:'academic'},materials:[material('writing','writing'),material('reading','reading')],tasks:[task('A','writing','writing'),task('R','reading','reading')],drafts:[essay],shares:[]};
 const sessions=[{owner_id:'qa',material_id:'reading',updated_at:'2026-11-28T02:00:00Z',state:{phase:'active',answers:{q:'one'},flagged:[],revealed:[],studyTaskId:'R'}}];
 assert.deepEqual(learningResumes(data,sessions).map(x=>x.task.id),['R']);
 const local={...essay,body:'New work',submitted_version:undefined,updated_at:'2026-11-28T03:00:00Z'};
 assert.deepEqual(learningResumes({...data,localWritingDrafts:[local]},sessions).map(x=>[x.task.id,x.local??false]),[['A',true],['R',false]]);
});
