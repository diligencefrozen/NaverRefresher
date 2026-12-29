// NAVER's own article view keeps the order of photos, replies and like controls.
// Keep the iframe local to the preview, never store the article or its comments.
const nrCafePreview=(url,host,{ready,fail,escape,interact})=>{
  if (url.origin!==location.origin) return;
  const address=new URL(url);
  if (/^\/(f-e|ca-fe)\/cafes\/\d+\/articles\/\d+\/?$/.test(address.pathname)) {
    address.pathname=address.pathname.replace(/^\/f-e\//,'/ca-fe/');
    address.searchParams.set('fromNext','true');
  }
  const frame=host.ownerDocument.createElement('iframe');
  frame.title='카페 글과 댓글';
  frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-popups');
  frame.inert=true;
  frame.src=address.href;
  host.append(frame);
  let timer,observer,doc,stopped=false;
  const until=performance.now()+12000;
  const keydown=event=>{
    if (event.key==='Escape' && !event.isComposing && !event.defaultPrevented) escape();
  };
  function stop() {
    stopped=true;
    clearTimeout(timer);
    observer?.disconnect();
    doc?.removeEventListener('keydown',keydown);
    if (interact) doc?.removeEventListener('pointerdown',interact,true);
    frame.remove();
  }
  function inspect() {
    if (stopped || !host.isConnected) return stop();
    if (performance.now()>until) { stop(); fail(); return; }
    const page=frame.contentDocument;
    doc=page?.querySelector('iframe[name=cafe_main],iframe#cafe_main')?.contentDocument || page;
    const root=doc?.querySelector('.article_viewer,.ArticleViewer,#postContent,.ArticleContentBox .se-main-container');
    const body=root?.querySelector('.se-main-container') || root;
    if (!body?.getClientRects().length || getComputedStyle(body).visibility!=='visible' ||
        body.closest('[data-nr-filtered="hide"],[aria-hidden=true]') ||
        (!body.innerText.trim() && !body.querySelector('img,video,iframe'))) {
      timer=setTimeout(inspect,180);
      return;
    }
    const images=()=>[...body.querySelectorAll('img.se-image-resource,.se-module-image img,#postContent img')]
      .filter(img=>img.getClientRects().length && !img.closest('.se-sticker,.se-module-oglink'));
    doc.documentElement.dataset.nrArticlePreview='';
    doc.addEventListener('keydown',keydown);
    if (interact) doc.addEventListener('pointerdown',interact,true);
    function numberPhotos() {
      const holders=new Set();
      for (const img of images()) {
        const wrap=img.closest('.se-module-image') || img.parentElement;
        if (!wrap || holders.has(wrap)) continue;
        holders.add(wrap);
        wrap.dataset.nrPhotoOrder=String(holders.size).padStart(2,'0');
      }
    }
    numberPhotos();
    observer=new MutationObserver(numberPhotos);
    observer.observe(body,{childList:true,subtree:true,attributeFilter:['src']});
    frame.inert=false;
    frame.classList.add('nr-ready');
    ready(doc);
  }
  inspect();
  return stop;
};
