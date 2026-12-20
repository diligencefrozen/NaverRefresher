(async()=>{
 const $=id=>document.getElementById(id);
 const main=document.querySelector('main');
 $('tools').addEventListener('click',()=>{
   if (!$('toolPanel').hasAttribute('src')) $('toolPanel').src='tools.html';
   main.hidden=true;
   $('services').hidden=false;
   $('back').focus();
 });
 $('back').addEventListener('click',()=>{
   $('services').hidden=true;
   main.hidden=false;
   $('tools').focus();
 });
 $('full').addEventListener('click',()=>chrome.runtime.openOptionsPage().catch(()=>{
   $('toolStatus').textContent='설정 화면을 열 수 없습니다.';
 }));
 const controls=['google','clean','customEnabled','save','clear'];
 const tabs=[...document.querySelectorAll('.tabs button[data-key]')];
 const drafts={};
 let state={...DEFAULTS}, field='customCss', busy=false;
 document.querySelector('.version').textContent='v'+chrome.runtime.getManifest().version;
 function status(t){$('status').textContent=t;}
 function render(){ $('google').checked=googleEnabled(state); $('customEnabled').checked=!!state.customEnabled; const count=CLEAN_KEYS.filter(k=>state[k]).length; $('clean').checked=count===CLEAN_KEYS.length; $('clean').indeterminate=count>0&&count<CLEAN_KEYS.length; $('cleanHint').textContent=$('clean').indeterminate?'일부 설정만 적용 중':'화면을 간결하게 정리'; }
 async function run(action){if(busy)return;busy=true;controls.forEach(id=>$(id).disabled=true);try{await action();}catch(e){status('설정을 처리하지 못했습니다. 다시 시도해 주세요.');}finally{render();controls.forEach(id=>$(id).disabled=false);busy=false;}}
 async function update(patch){await chrome.storage.local.set(patch);Object.assign(state,patch);render();}
 const pendingChanges={};
 let ready=false;
 chrome.storage.onChanged.addListener((changes,area)=>{
   if(area!=='local')return;
   for(const key of Object.keys(DEFAULTS))if(key in changes)
     (ready?state:pendingChanges)[key]=changes[key].newValue??DEFAULTS[key];
   if(ready)render();
 });
 try{
   state={...await chrome.storage.local.get(DEFAULTS),...pendingChanges};
   ready=true;
   $('google').disabled=false;
 }catch(e){status('설정을 불러오지 못했습니다. 팝업을 다시 열어 주세요.');controls.forEach(id=>$(id).disabled=true);return;}
 for(const tab of tabs) {
   const key=tab.dataset.key;
   drafts[key]=state[key]||'';
   tab.addEventListener('click',()=>select(tab));
 }
 $('css').value=drafts[field];
 render();
 $('google').addEventListener('change',()=>{
   const on=$('google').checked;
   render(); // Reflect only successfully stored consent.
   run(async()=>{
     await update(on?{google:true,googleConsent:true}:{google:false});
     status('설정을 저장했습니다.');
   });
 });
 $('customEnabled').addEventListener('change',()=>{
   const value=$('customEnabled').checked;
   run(async()=>{await update({customEnabled:value});status('설정을 저장했습니다.');});
 });
 $('clean').addEventListener('change',()=>{const value=!CLEAN_KEYS.every(k=>state[k]);run(async()=>{await update(Object.fromEntries(CLEAN_KEYS.map(k=>[k,value])));status('설정을 저장했습니다.');});});
 function select(tab){
   drafts[field]=$('css').value;
   field=tab.dataset.key;
   $('css').value=drafts[field];
   $('cssLabel').textContent=tab.textContent+' CSS 코드';
   for(const button of tabs)button.setAttribute('aria-pressed',String(button===tab));
   status(field==='customCommonCss'?'네이버 전체에 공통 CSS를 먼저 적용합니다.':'');
 }
 $('save').onclick=()=>{const key=field,value=$('css').value;run(async()=>{await update({[key]:value,customEnabled:true});drafts[key]=value;status('CSS를 저장하고 적용했습니다.');});};
 $('clear').onclick=()=>{const key=field;run(async()=>{await update({[key]:''});drafts[key]='';if(field===key)$('css').value='';status('선택한 범위의 CSS를 삭제했습니다.');});};
})();
