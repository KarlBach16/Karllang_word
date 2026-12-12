// Read-only audit harness: real source in isolated VMs; no network or real storage.
// These checks demonstrate the audited behavior, not the desired fixed behavior.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const load = (ctx, f) => vm.runInContext(read(f), ctx, {filename:f});
const quiet = {log(){},info(){},warn(){}};
(async () => {
  const ctx = vm.createContext({SETTINGS:{studyLang:'de'}});
  load(ctx, 'www/js/features/training-start.js');
  const counts = {}, ids = new Set(), issues = [];
  let bytes=0,total=0;
  for (const lang of fs.readdirSync(path.join(root,'www/data'))) {
    const dir=path.join(root,'www/data',lang);
    if(!fs.statSync(dir).isDirectory()) continue;
    for(const file of fs.readdirSync(dir).filter(x=>x.endsWith('.js'))) {
      const source=fs.readFileSync(path.join(dir,file),'utf8');
      const symbol=source.match(/const\s+(WORDS_\w+)\s*=/)[1];
      const words=vm.runInNewContext(source+';'+symbol,{}, {timeout:5000});
      bytes+=Buffer.byteLength(source);
      counts[lang]??={total:0,cramEligible:0};
      for(const w of words) {
        total++;counts[lang].total++;
        const key=lang+'|'+w.id;
        if(ids.has(key))issues.push(['duplicate',key]); ids.add(key);
        if(!w.id||!w.lemma||w.lang!==lang||!['A1','A2','B1','B2'].includes(w.cefr))issues.push(['schema',key]);
        for(const ui of ['ko','en','de','es','fr','it','pt','ja','zh','ru'])if(!w.meanings?.[ui]?.trim())issues.push(['meaning',key,ui]);
        ctx.SETTINGS.studyLang=lang;ctx.word=w;
        counts[lang].cramEligible+=+vm.runInContext('belongsToCurrentStudyLang(word)',ctx);
      }
    }
  }
  console.log('DATA',JSON.stringify({total,bytes,issueCount:issues.length,examples:issues.slice(0,10),counts}));
  assert.equal(counts.pl.cramEligible,0);

  const data = new Map([['karllang_word_de_demo','{"level":3}']]);
  let clock=1000,fail=false;
  const store={get length(){return data.size},key:i=>[...data.keys()][i],getItem:k=>data.get(k)??null,setItem(k,v){if(fail)throw Error('quota');data.set(k,v)},removeItem:k=>data.delete(k)};
  const backup=vm.createContext({window:{localStorage:store},console:quiet,Date:class extends Date{static now(){return ++clock}},STORAGE_KEYS:{SRS_PREFIX:'karllang_word_'},getSrsKey:(id,lang)=>'karllang_word_'+lang+'_'+id,normalizeSyncSrsLevel:x=>x,toSyncInteger:x=>x});
  load(backup,'www/js/core/storage.js');load(backup,'www/js/sync/local-apply.js');
  const sizes=[];for(let i=0;i<7;i++){const k=vm.runInContext('backupCurrentLocalSyncData()',backup);sizes.push(data.get(k).length)}
  console.log('RECURSIVE_BACKUP_BYTES',JSON.stringify(sizes));
  fail=true;
  const key=vm.runInContext('backupCurrentLocalSyncData()',backup);
  vm.runInContext('applySrsStatesByLang({de:{demo:{level:4,lastReviewed:1,nextDue:2,isNew:false}}})',backup);
  assert.equal(data.has(key),false);assert.equal(data.has('karllang_word_de_demo'),false);
  console.log('QUOTA_FAILURE',{backupReportedButMissing:!data.has(key),oldSrsDeleted:!data.has('karllang_word_de_demo')});

  let remote=9, local=2;const order=[];
  const sync=vm.createContext({console:quiet,setTimeout,clearTimeout,getCurrentAuthUserId:()=> 'user',isAutoSyncSuppressed:()=>false,fetchRemoteSyncSnapshot:async()=>({syncMeta:{first_migration_completed:true}}),pushLocalSyncSnapshot:async()=>{order.push('push');remote=local;return{}},DOM:{accountSyncCheckBtn:{},accountSyncStatus:{}},trKey:(_,f)=>f});
  load(sync,'www/js/sync/auto-sync.js');load(sync,'www/js/sync/remote-diff.js');
  sync.checkRemoteLocalSyncDiff=async()=>{order.push('compare');return{hasDifference:remote!==local}};
  await vm.runInContext('runManualRemoteSyncCheck()',sync);
  assert.equal(remote,2);console.log('MANUAL_CHECK',{order,remoteBefore:9,remoteAfter:remote});

  const flags={phase:'QUESTION'},input={value:'cafe\u0301'};
  const copy=vm.createContext({console:quiet,APP_STATE:{...flags,currentCard:{word:{lemma:'café'}}},SETTINGS:{mode:'copy'},TRAINING_MODE_ACTIVE:false,TRAINING_MODE_KIND:'none',WRONG_PRACTICE_ACTIVE:false,DOM:{answerInput:input,copyGhost:{textContent:'café'},feedback:{}},t:()=>({}),buildStudyForm:w=>w.lemma,applyAnswerEffect:()=>{},trKey:(_,f)=>f,focusInputWithoutScroll:()=>{},requestAnimationFrame:()=>{},setTimeout:()=>{}});
  load(copy,'www/js/study/answer-flow.js');load(copy,'www/js/features/answer-autosubmit.js');
  const result=vm.runInContext('checkAnswerInputAutoSubmit()',copy);
  assert.equal(result,true);assert.equal(copy.APP_STATE.phase,'QUESTION');assert.equal(input.value,'');
  console.log('NFC_COPY',{autoSubmitAccepted:result,phase:copy.APP_STATE.phase,input:input.value,feedback:copy.DOM.feedback.textContent});

  const mapper=vm.createContext({});load(mapper,'www/js/sync/local-mappers.js');
  console.log('MIXED_TIME_UNITS',vm.runInContext('({srsOnly:getLastStudiedAtForLang("de",{de:{x:{lastReviewed:20000,nextDue:20015}}},{}),withMistake:getLastStudiedAtForLang("de",{de:{x:{lastReviewed:20000,nextDue:20015}}},{de:{x:{lastWrongAt:1728000000000}}})})',mapper));

  const train=vm.createContext({DOM:{trainingSummary:{style:{color:'rgb(225, 29, 72)'},textContent:'warning'}}});load(train,'www/js/app/native-training.js');
  assert.equal(vm.runInContext('getNativeTrainingPayload().statusTone',train),'default');
  console.log('NATIVE_WARNING_TONE','rgb(225, 29, 72) -> default');
})().catch(e=>{console.error(e);process.exitCode=1});
