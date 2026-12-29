// Per-document lifecycle for optional service tools. Isolated world only.
const nrTools = (() => {
  const normalize = value => String(value ?? '').normalize('NFKC').trim().toLowerCase();
  const lines = value => typeof value === 'string' ? value.split(/\r?\n/).map(v=>v.trim()).filter(Boolean) : [];
  const words = value => lines(value).map(normalize);
  const contains = (text, list) => {
    const value = normalize(text);
    return list.some(term=>value.includes(term));
  };
  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function button(label, action) {
    const node = element('button', label);
    node.type = 'button';
    node.addEventListener('click', event=>{
      if (event.isTrusted) action(event);
    });
    return node;
  }
  function text(node, value) {
    if (node.textContent !== value) node.textContent = value;
  }

  function mount({key, enabled, dataKeys=()=>[], draw, attributes=[], events=[]}) {
    let prefs = {}, records = {}, generation = 0, timer = 0, active = false;
    const marks = new Map(), parts = new Map();
    let cycle = 0;
    let filtersChanged=false;
    const observer = new MutationObserver(schedule);
    function mark(node, name, value='') {
      if (!node) return;
      const attr = 'data-nr-'+name;
      if (!marks.has(node)) marks.set(node,new Map());
      marks.get(node).set(attr,cycle);
      if (node.getAttribute(attr)!==value) {
        node.setAttribute(attr,value);
        if (name==='filtered' || name==='block-kind') filtersChanged=true;
      }
    }
    function part(parent, name, create) {
      if (!parts.has(parent)) parts.set(parent,new Map());
      const group = parts.get(parent);
      if (!group.has(name)) {
        const node = create();
        node.setAttribute('data-nf-owned','');
        group.set(name,{node});
      }
      const item = group.get(name);
      item.cycle = cycle;
      if (item.node.parentNode!==parent) parent.append(item.node);
      return item.node;
    }
    function sweep() {
      for (const [node,attrs] of marks) {
        for (const [name,stamp] of attrs) if (stamp!==cycle) {
          node.removeAttribute(name);
          if (name==='data-nr-filtered' || name==='data-nr-block-kind') filtersChanged=true;
          attrs.delete(name);
        }
        if (!attrs.size) marks.delete(node);
      }
      for (const [parent,group] of parts) {
        for (const [name,item] of group) if (item.cycle!==cycle) {
          item.node.dispose?.();
          item.node.remove();
          group.delete(name);
        }
        if (!group.size) parts.delete(parent);
      }
    }
    function schedule() {
      if (active && !timer) timer=setTimeout(render,150);
    }
    function render() {
      clearTimeout(timer);
      timer=0;
      observer.disconnect();
      cycle++;
      try {
        if (active && document.body) draw(prefs,records,{mark,part,schedule});
      } catch {
        cycle++; // Return the native document on an unexpected layout.
      }
      sweep();
      if (filtersChanged) {
        filtersChanged=false;
        globalThis.nrRefreshBlockCount?.();
      }
      if (active) {
        const fields=typeof attributes==='function' ? attributes(prefs) : attributes;
        observer.observe(document,{childList:true,subtree:true,characterData:true,
          ...(fields.length ? {attributeFilter:fields} : {})});
      }
    }
    function stop() {
      active=false;
      prefs={};
      records={};
      for (const type of events) document.removeEventListener(type,schedule,true);
      window.navigation?.removeEventListener('currententrychange',schedule);
      render();
    }
    async function load() {
      const id=++generation;
      try {
        const saved=(await chrome.storage.local.get(key))[key] || {};
        if (id!==generation) return;
        if (!enabled(saved)) { stop(); return; }
        const keys=dataKeys(saved);
        const values=keys.length ? await chrome.storage.local.get(keys) : {};
        if (id!==generation) return;
        prefs=saved;
        records=values;
        active=true;
        for (const type of events) document.addEventListener(type,schedule,true);
        window.navigation?.addEventListener('currententrychange',schedule);
        render();
      } catch { if (id===generation) stop(); }
    }
    chrome.storage.onChanged.addListener((changes,area)=>{
      if (area!=='local') return;
      if (key in changes) {
        if (!enabled(changes[key].newValue || {})) { generation++; stop(); }
        else load();
        return;
      }
      if (!active) return;
      for (const name of dataKeys(prefs)) if (name in changes) {
        records[name]=changes[name].newValue;
        schedule();
      }
    });
    window.addEventListener('pagehide',()=>{ generation++;stop(); });
    window.addEventListener('pageshow',e=>{ if (e.persisted) load(); });
    load();
  }
  return {mount,normalize,lines,words,contains,element,button,text};
})();
