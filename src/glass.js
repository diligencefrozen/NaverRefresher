// Shared by the popup and options page. Selection and focus stay on native controls.
(() => {
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const light=matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference) and (prefers-reduced-transparency: no-preference)');

  function followSelection(group,selector,attribute) {
    const lens=document.createElement('span');
    lens.className='lens';
    lens.setAttribute('aria-hidden','true');
    group.prepend(lens);
    let selected=null, motion=null;
    function place() {
      const item=group.querySelector(selector);
      if (!item?.offsetWidth) { selected=null; return; }
      const moving=selected && selected!==item && !reduce.matches;
      const previous=moving && lens.getBoundingClientRect();
      motion?.cancel();
      selected=item;
      Object.assign(lens.style,{
        left:item.offsetLeft+'px',top:item.offsetTop+'px',
        width:item.offsetWidth+'px',height:item.offsetHeight+'px'
      });
      if (!moving) return;
      // Start at the current visual position, including interrupted moves.
      const next=lens.getBoundingClientRect();
      const x=previous.left-next.left, y=previous.top-next.top;
      const stretch=Math.abs(x)>Math.abs(y) ? 'scale(1.18,.94)' : 'scale(.96,1.15)';
      motion=lens.animate([
        {transform:'translate('+x+'px,'+y+'px)'},
        {transform:'translate('+x*.35+'px,'+y*.35+'px) '+stretch,offset:.4},
        {transform:'translate('+(-x*.018)+'px,'+(-y*.018)+'px) scale(.99,1.02)',offset:.78},
        {transform:'none'}
      ],{duration:390,easing:'cubic-bezier(.25,.62,.34,1)'});
    }
    new MutationObserver(place).observe(group,{subtree:true,attributeFilter:[attribute]});
    new ResizeObserver(place).observe(group);
    reduce.addEventListener('change',place);
    place();
  }
  followSelection(document.querySelector('nav'),'a[aria-current]','aria-current');
  followSelection(document.querySelector('.tabs'),'button[aria-pressed="true"]','aria-pressed');

  let panel=null, frame=0;
  function clear() {
    cancelAnimationFrame(frame);
    panel?.classList.remove('illuminated');
    panel=null;
  }
  function illuminate(event) {
    const target=event.target.closest('nav,.overview,.card,fieldset');
    if (target!==panel) clear();
    if (!target) return;
    panel=target;
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(()=>{
      const rect=panel.getBoundingClientRect();
      panel.style.setProperty('--light-x',event.clientX-rect.left+'px');
      panel.style.setProperty('--light-y',event.clientY-rect.top+'px');
      panel.classList.add('illuminated');
    });
  }
  function syncLight() {
    clear();
    if (light.matches) document.addEventListener('pointermove',illuminate,{passive:true});
    else document.removeEventListener('pointermove',illuminate);
  }
  light.addEventListener('change',syncLight);
  document.addEventListener('pointerleave',clear);
  document.addEventListener('scroll',clear,true);
  syncLight();
})();
