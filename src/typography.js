(() => {
  const root=document.documentElement,probe=document.createElement('span');
  probe.setAttribute('aria-hidden','true');
  probe.style.cssText='position:absolute;visibility:hidden;pointer-events:none;width:1rem;height:1rem;inset:0;overflow:hidden';
  document.body.append(probe);
  const update=()=>{const next=parseFloat(getComputedStyle(root).fontSize)>=24?'true':'false';if(root.dataset.epLargeType!==next)root.dataset.epLargeType=next;};
  update();
  if(typeof ResizeObserver==='function')new ResizeObserver(update).observe(probe);
})();
