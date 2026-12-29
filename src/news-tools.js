(() => {
  const {mount,words,contains}=nrTools;
  const headline=[
    '.sa_text_title','.cnf_news_title','.cjs_t','.rankingnews_list .list_title',
    '.cluster_text_headline','.sh_text_headline','.newsflash_body .type06_headline dt:not(.photo) a',
    '.list_body dt:not(.photo) a','.press_edit_news_title','.cc_text_title',
    '.comp_article_list .title','.news_list .news_tit','a[href*="/article/"]'
  ].join(',');
  const card='.sa_item,.cnf_news_item,.cjs_news_item,.cluster_item,.sh_item,.rankingnews_list li,.list_body li,.press_edit_news_item';
  const outsideList='#dic_area,#newsct_article,.newsct_article,#comment,.u_cbox,header,nav,footer,[data-nf-owned]';

  function itemFor(node) {
    const link=node.closest('a') || node.querySelector('a');
    if (!link || node.closest(outsideList)) return null;
    const title=node.textContent.trim();
    if (!title || title.length>500) return null;
    if (node.matches('a[href*="/article/"]')) {
      if (!/(^|\.)news\.naver\.com$/.test(node.hostname)) return null;
      if (!/\/article\/\d+\/\d+/.test(node.pathname)) return null;
    }
    const box=node.closest(card) || link;
    // A group containing several independent articles is never hidden as one.
    for (const other of box.querySelectorAll('a[href*="/article/"]')) {
      if (other.pathname!==link.pathname) return {box:link,title};
    }
    return {box,title};
  }
  function draw(prefs,records,{mark}) {
    if (prefs.comments) {
      const areas='#comment,#newsct_comment,#cbox_module,.newsct_comment,.u_cbox';
      for (const node of document.querySelectorAll(areas)) {
        if (node.querySelector('#dic_area,#newsct_article') || node.closest('#dic_area,#newsct_article')) continue;
        if (node.parentElement?.closest(areas)) continue;
        mark(node,'filtered','hide');
        mark(node,'block-kind','comments');
      }
    }
    if (!prefs.filter) return;
    const include=words(prefs.include), exclude=words(prefs.exclude);
    if (!include.length && !exclude.length) return;
    const items=new Map();
    for (const node of document.querySelectorAll(headline)) {
      const item=itemFor(node);
      if (!item) continue;
      if (!items.has(item.box) || !node.matches('a')) items.set(item.box,item.title);
    }
    for (const [box,title] of items) {
      if (contains(title,exclude)) mark(box,'filtered',prefs.mode==='hide'?'hide':'blur');
      else if (contains(title,include)) mark(box,'interest');
      else if (prefs.only && include.length) mark(box,'filtered','hide');
    }
  }
  mount({key:'nrNews',enabled:p=>p.filter || p.comments,draw,attributes:['href','id','class']});
})();
