(async()=>{
 const $=id=>document.getElementById(id);
 const controls=['google','clean','customEnabled','save','clear','reset','resume'];
 let state={...DEFAULTS}, field='customCss', drafts={customCss:'',customSearchCss:''}, busy=false;
 function status(t){$('status').textContent=t;}
 function render(){ $('google').checked=!!state.google; $('customEnabled').checked=!!state.customEnabled; const count=CLEAN_KEYS.filter(k=>state[k]).length; $('clean').checked=count===CLEAN_KEYS.length; $('clean').indeterminate=count>0&&count<CLEAN_KEYS.length; $('cleanHint').textContent=$('clean').indeterminate?'일부 설정만 적용 중':'화면을 간결하게 정리'; }
 async function run(action){if(busy)return;busy=true;controls.forEach(id=>$(id).disabled=true);try{await action();}catch(e){status('설정을 처리하지 못했습니다. 다시 시도해 주세요.');console.warn('[NaverRefresher]',e);}finally{render();controls.forEach(id=>$(id).disabled=false);busy=false;}}
 async function update(patch){await chrome.storage.local.set(patch);Object.assign(state,patch);render();}
 try{state=await chrome.storage.local.get(DEFAULTS);}catch(e){status('설정을 불러오지 못했습니다. 팝업을 다시 열어 주세요.');controls.forEach(id=>$(id).disabled=true);return;}
 drafts={customCss:state.customCss,customSearchCss:state.customSearchCss};$('css').value=drafts[field]||'';render();
 for(const key of ['google','customEnabled'])$(key).addEventListener('change',()=>{const value=$(key).checked;run(async()=>{await update({[key]:value});status('설정을 저장했습니다.');});});
 $('clean').addEventListener('change',()=>{const value=!CLEAN_KEYS.every(k=>state[k]);run(async()=>{await update(Object.fromEntries(CLEAN_KEYS.map(k=>[k,value])));status('설정을 저장했습니다.');});});
 function select(key){drafts[field]=$('css').value;field=key;$('css').value=drafts[field]||'';$('homeTab').setAttribute('aria-pressed',String(field==='customCss'));$('searchTab').setAttribute('aria-pressed',String(field==='customSearchCss'));status('');}
 $('homeTab').onclick=()=>select('customCss');$('searchTab').onclick=()=>select('customSearchCss');
 $('save').onclick=()=>{const key=field,value=$('css').value;run(async()=>{await update({[key]:value,customEnabled:true});drafts[key]=value;status('CSS를 저장하고 적용했습니다.');});};
 $('clear').onclick=()=>{const key=field;run(async()=>{await update({[key]:''});drafts[key]='';if(field===key)$('css').value='';status('선택한 페이지의 CSS를 삭제했습니다.');});};
 $('reset').onclick=()=>{if(!confirm('모든 설정과 사용자 CSS를 기본값으로 복원할까요?'))return;run(async()=>{await update(DEFAULTS);drafts={customCss:'',customSearchCss:''};$('css').value='';status('기본값으로 복원했습니다.');});};
 $('resume').onclick=()=>run(async()=>{await update({google:true});try{const [tab]=await chrome.tabs.query({active:true,currentWindow:true});const r=await chrome.tabs.sendMessage(tab.id,{type:'resume'});status(r?.ok?'현재 페이지에 요청했습니다.':'네이버 검색 페이지를 열어 주세요.');}catch{status('네이버 검색 페이지에서 실행해 주세요.');}});
 chrome.storage.onChanged.addListener((changes,area)=>{if(area!=='local')return;for(const key of Object.keys(DEFAULTS))if(key in changes)state[key]=changes[key].newValue??DEFAULTS[key];render();});
})();
