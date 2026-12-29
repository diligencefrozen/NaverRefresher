(() => {
  const $=id=>document.getElementById(id);
  const format='naver-refresher';
  const collections=['nrBooks','nrPlaces','nrMuted','nrRead','nrLikes'];
  const forms=new Map([...document.forms].map(form=>[form.dataset.key,form]));
  let pending=null;

  function check(condition) {
    if (!condition) throw new Error('Invalid backup');
  }
  function object(value) {
    check(value!==null && typeof value==='object' && !Array.isArray(value));
  }

  // Only fields actually supported by the service forms may be restored.
  function validate(settings) {
    object(settings);
    check(Object.keys(settings).length===BACKUP_KEYS.length);
    for (const key of BACKUP_KEYS) {
      check(Object.hasOwn(settings,key));
      const value=settings[key];
      if (!forms.has(key)) {
        check(typeof value===typeof DEFAULTS[key]);
        if (typeof value==='string') check(value.length<=$('css').maxLength);
        continue;
      }
      object(value);
      const fields=[...forms.get(key).elements].filter(field=>field.name);
      for (const [name,setting] of Object.entries(value)) {
        const field=fields.find(input=>input.name===name);
        // Older exports contain per-feature switches now controlled by 화면 정리.
        if (key==='nrChzzk' && ['ranking','badges','categories','missions','recommended','featured',
            'filterChannels','filterTags','filterSections','mute'].includes(name)) {
          check(typeof setting==='boolean');
          continue;
        }
        check(field);
        if (field.type==='checkbox') check(typeof setting==='boolean');
        else if (field.type==='number') check(typeof setting==='string' && /^\d{2,3}$/.test(setting) &&
          Number(setting)>=Number(field.min) && Number(setting)<=Number(field.max));
        else if (field.tagName==='SELECT') check([...field.options].some(option=>option.value===setting));
        else check(typeof setting==='string' && setting.length<=field.maxLength);
      }
    }
  }

  function report(message) {
    $('backupStatus').textContent=message;
    if (!$('backup').hidden) $('backupStatus').scrollIntoView({block:'nearest'});
  }
  function resetReview() {
    pending=null;
    $('reviewBackup').hidden=true;
    $('replaceLibrary').checked=false;
    $('backupName').textContent='';
    $('backupSummary').textContent='';
    $('recordCount').textContent='';
    $('backupStatus').textContent='';
  }
  function hasDrafts() {
    if (!document.querySelector('nav .dirty')) return false;
    report('주황색 점이 있는 메뉴의 변경 사항을 먼저 저장하세요.');
    return true;
  }

  $('exportBackup').onclick=async()=>{
    if (hasDrafts()) return;
    const include=$('includeLibrary').checked;
    $('exportBackup').disabled=true;
    try {
      const saved=await chrome.storage.local.get(include ? [...BACKUP_KEYS,...collections] : BACKUP_KEYS);
      const settings={};
      for (const key of BACKUP_KEYS) settings[key]=saved[key] ?? DEFAULTS[key] ?? {};
      validate(settings);
      const backup={format,version:3,settings};
      if (include) {
        backup.records={};
        for (const key of collections) {
          backup.records[key]=(saved[key] || []).map(({id,title,detail})=>({id,title,detail}));
        }
      }
      const file=new Blob([JSON.stringify(backup,null,2)],{type:'application/json'});
      const link=document.createElement('a');
      link.href=URL.createObjectURL(file);
      link.download='naver-refresher-'+new Date().toISOString().slice(0,10)+'.json';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      report('백업 파일 다운로드를 요청했습니다.');
    } catch { report('저장된 설정을 백업하지 못했습니다. 설정을 확인해 주세요.'); }
    finally { $('exportBackup').disabled=false; }
  };

  $('chooseBackup').onclick=()=>{
    if (!hasDrafts()) $('backupFile').click();
  };
  $('backupFile').onchange=async()=>{
    const [file]=$('backupFile').files;
    if (!file) return;
    $('backupFile').value='';
    resetReview();
    $('chooseBackup').disabled=true;
    try {
      check(file.size<=10*1024*1024);
      const backup=JSON.parse(await file.text());
      check(backup.format===format && [1,2,3].includes(backup.version));
      if (backup.version<3 && !Object.hasOwn(backup.settings,'nrChzzk')) {
        backup.settings.nrChzzk=(await chrome.storage.local.get({nrChzzk:{}})).nrChzzk;
      }
      if (backup.version===1 && !Object.hasOwn(backup.settings,'nrDark')) {
        backup.settings.nrDark=(await chrome.storage.local.get({nrDark:false})).nrDark;
      }
      validate(backup.settings);
      const hasRecords=Object.hasOwn(backup,'records');
      if (hasRecords) {
        object(backup.records);
        check(collections.every(key=>Array.isArray(backup.records[key])));
        const {nrBooks,nrPlaces,nrMuted,nrRead,nrLikes}=backup.records;
        $('recordCount').textContent='파일에 포함된 글 '+nrBooks.length+'개 · 장소 '+nrPlaces.length+
          '개 · 숨긴 닉네임 '+nrMuted.length+'개 · 읽음과 좋아요 '+(nrRead.length+nrLikes.length)+'건';
      } else $('recordCount').textContent='현재 보관함과 카페 활동 기록은 유지됩니다.';
      $('restoreRecords').hidden=!hasRecords;
      const {settings}=backup;
      const services=[...forms].filter(([key])=>Object.values(settings[key]).includes(true))
        .map(([,form])=>form.querySelector('h2').textContent);
      const cssCount=BACKUP_KEYS.filter(key=>typeof settings[key]==='string' && settings[key]).length;
      const cleanCount=CLEAN_KEYS.filter(key=>settings[key]).length;
      $('backupSummary').textContent='다크 모드 '+(settings.nrDark?'켜짐':'꺼짐')+' · 화면 정리 '+cleanCount+' / '+CLEAN_KEYS.length+'개 · 사용 서비스 '+
        (services.join(', ') || '없음')+' · CSS '+cssCount+'개';
      if (cssCount) settings.customEnabled=false;
      $('cssNotice').hidden=!cssCount;
      $('backupName').textContent=file.name;
      pending=backup;
      $('reviewBackup').hidden=false;
      $('backupName').focus();
    } catch { report('백업을 읽지 못했습니다. 네이버 차단기에서 만든 10MB 이하의 JSON 파일을 선택하세요.'); }
    finally { $('chooseBackup').disabled=false; }
  };
  $('cancelBackup').onclick=()=>{
    resetReview();
    $('chooseBackup').focus();
  };
  $('restoreBackup').onclick=async()=>{
    if (!pending || hasDrafts()) return;
    const records=$('replaceLibrary').checked ? pending.records : null;
    const controls=[$('chooseBackup'),$('restoreBackup'),$('cancelBackup'),$('replaceLibrary'),$('exportBackup')];
    controls.forEach(control=>control.disabled=true);
    try {
      const result=await chrome.runtime.sendMessage({
        type:'library',action:'restore',settings:pending.settings,records
      });
      if (!result?.ok) throw new Error();
      const cssOff=!$('cssNotice').hidden;
      resetReview();
      report((records?'설정과 보관함, 활동 기록을 복원했습니다.':'설정을 복원했습니다.')+
        (cssOff?' 사용자 CSS는 확인 후 켜세요.':''));
    } catch { report('복원하지 못했습니다. 백업 파일의 내용과 기기의 저장 공간을 확인하세요.'); }
    finally { controls.forEach(control=>control.disabled=false); }
  };
})();
