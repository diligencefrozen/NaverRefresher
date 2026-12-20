(() => {
  const {mount,element,button,words,normalize,text}=nrTools;
  if (window!==window.top && !/^https:\/\/([\w-]+\.)*blog\.naver\.com$/.test(location.ancestorOrigins?.[0])) return;
  function paragraphText(paragraph) {
    // SmartEditor puts the empty-state hint inside the paragraph itself.
    const walker=document.createTreeWalker(paragraph,NodeFilter.SHOW_TEXT);
    let result='';
    while (walker.nextNode()) {
      const node=walker.currentNode;
      if (!node.parentElement.closest('.se-placeholder,.__se_placeholder,[aria-hidden="true"]')) result+=node.data;
    }
    return result.replace(/[\u200b\ufeff]/g,'');
  }
  function draw(prefs,records,{part}) {
    const editor=document.querySelector('.se-editor .se-content,.se-editor .se-main-container,.se-main-container,.se-content');
    if (!editor || !editor.isConnected) return;
    if (!editor.closest('.se-editor') && !editor.querySelector('[contenteditable="true"]') &&
        !document.querySelector('.se-toolbar,.se-toolbar-container')) return;
    const paragraphs=[...editor.querySelectorAll('.se-text-paragraph')]
      .filter(p=>!p.closest('.se-documentTitle,.se-placeholder,.se-caption,[data-nf-owned]'));
    const body=paragraphs.map(paragraphText).join('\n');
    const length=Array.from(body).length;
    const compact=Array.from(body.replace(/\s/g,'')).length;
    const total=selector=>editor.querySelectorAll(selector).length;
    const photos=total('.se-image .se-image-resource,.se-imageStrip .se-image-resource,.se-component.se-image:not(:has(.se-image-resource))');
    const video=total('.se-component.se-video,.se-component.se-oembed:has(video)');
    const places=total('.se-component.se-placesMap,.se-component.se-map,.se-component.se-place');
    const content=normalize(body);
    const terms=[...new Set(words(prefs.keywords))].slice(0,10);
    const counts=terms.map(term=>term+' '+(content.split(term).length-1)+'회');
    const panel=part(document.body,'counter',()=>{
      const node=element('aside',null,'nr-assist nr-float');
      node.setAttribute('aria-label','본문 작성 통계');
      const detail=element('div');
      const toggle=button('접기',()=>{
        detail.hidden=!detail.hidden;
        toggle.textContent=detail.hidden?'펼치기':'접기';
        toggle.setAttribute('aria-expanded',String(!detail.hidden));
      });
      toggle.setAttribute('aria-expanded','true');
      node.append(element('strong'),toggle,detail);
      return node;
    });
    text(panel.firstChild,'본문 '+length.toLocaleString('ko-KR')+'자');
    text(panel.lastChild,['공백 제외 '+compact.toLocaleString('ko-KR')+'자',
      '사진 '+photos+' · 영상 '+video+' · 장소 '+places,...counts].join('\n'));
  }
  mount({key:'nrBlog',enabled:p=>p.counter,draw,events:['input','compositionend'],attributes:['contenteditable']});
})();
