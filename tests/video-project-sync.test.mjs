import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const bundle = await build({entryPoints:['src/services/videoProjectSync.ts'],bundle:true,write:false,format:'esm',platform:'browser'});
const api = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const shot = id => ({id,sceneId:'scene',actionSummary:id,cameraMovement:'static',characters:[],keyframes:[{id:'frame-'+id,type:'start',visualPrompt:id,status:'completed',imageUrl:'https://example.test/'+id+'.png'}],interval:{id:'video-'+id,videoUrl:'https://example.test/'+id+'.mp4',status:'completed'}});
const project = (time, shots) => ({id:'project',sessionId:'session',title:'project',createdAt:1,lastModified:time,stage:'director',rawScript:'script',targetDuration:'60s',language:'中文',scriptData:null,shots,isParsingScript:false});

test('older cloud snapshots cannot truncate local shots or discard generated media', () => {
 const local = project(200,[shot('first'),shot('second')]);
 const remote = project(100,[shot('first')]);
 const [merged] = api.mergeVideoProjectSessions([{id:'session',sessionContent:JSON.stringify(remote),updateTime:'2030-01-01'}],[local]);
 assert.deepEqual(merged.shots,local.shots);
 assert.equal(merged.lastModified,200);
});
test('newer revisions keep intentional deletions and use shot IDs without position mixing', () => {
 const old = project(100,[shot('first'),shot('second')]);
 for (const shots of [[],[shot('second'),shot('first')]]) {
  const latest = project(200,shots);
  const [merged] = api.mergeVideoProjectSessions([{id:'session',sessionContent:JSON.stringify(latest)}],[old]);
  assert.deepEqual(merged.shots,shots);
 }
});
test('current content is read even when sessionContent still contains the initial template', () => {
 const initial = project(100,[]);
 const latest = project(200,[shot('saved')]);
 const [merged] = api.mergeVideoProjectSessions([{id:'session',sessionContent:JSON.stringify(initial),content:JSON.stringify(latest)}],[]);
 assert.deepEqual(merged.shots,latest.shots);
});
test('metadata-only and malformed list rows preserve complete local projects', () => {
 const local = project(200,[shot('saved')]);
 for (const content of [undefined,'{invalid','[]','null']) {
  const [merged] = api.mergeVideoProjectSessions([{id:'session',content,updateTime:'2030-01-01'}],[local]);
  assert.deepEqual(merged.shots,local.shots);
  assert.equal(merged.lastModified,200);
 }
});
test('history is selected by revision, not API array order, including empty revisions', () => {
 const initial = project(100,[]);
 const latest = project(200,[shot('saved')]);
 assert.deepEqual(api.latestProjectHistory([{content:JSON.stringify(latest)},{content:'invalid'},{content:JSON.stringify(initial)}]).shots,latest.shots);
 assert.deepEqual(api.latestProjectHistory([{content:JSON.stringify(project(300,[]))},{content:JSON.stringify(latest)}]).shots,[]);
});

test('metadata-only projects stay summaries until real saved content loads', () => {
 const [entry] = api.mergeVideoProjectSessions([{id:'session',sessionTitle:'saved title'}],[]);
 assert.equal(entry.summaryOnly,true);
 const full = api.normalizeVideoProject({...entry,...project(200,[shot('saved')])});
 assert.equal('summaryOnly' in full,false);
 assert.equal(full.shots.length,1);
});
