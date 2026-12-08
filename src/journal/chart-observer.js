  const epChartCallbacks=new Map();
  let epChartObserver,epChartThemeObserver;
  function epChartMetrics(element,fallback=320){
    const style=getComputedStyle(element),root=getComputedStyle(document.documentElement);
    return {width:Math.max(160,Math.round(element.clientWidth||fallback)),axis:Math.max(12,parseFloat(style.fontSize)||parseFloat(root.fontSize)*.8125||13),family:style.fontFamily||root.fontFamily||'system-ui',root};
  }
  function epObserveChart(element,draw){
    draw();
    requestAnimationFrame(()=>{
      if(!element.isConnected)return;
      for(const item of epChartCallbacks.keys())if(!item.isConnected){epChartObserver?.unobserve(item);epChartCallbacks.delete(item);}
      let last='';
      const redraw=()=>{if(!element.isConnected)return;const m=epChartMetrics(element),key=m.width+':'+m.axis+':'+m.root.getPropertyValue('--muted')+':'+m.root.getPropertyValue('--accent-link');if(key===last)return;last=key;draw();};
      epChartCallbacks.set(element,redraw);redraw();
      if(typeof ResizeObserver==='function'){
        epChartObserver??=new ResizeObserver(entries=>{for(const {target} of entries){if(!target.isConnected){epChartObserver.unobserve(target);epChartCallbacks.delete(target);}else epChartCallbacks.get(target)?.();}});
        epChartObserver.observe(element);
      }
      if(!epChartThemeObserver&&typeof MutationObserver==='function'){
        epChartThemeObserver=new MutationObserver(()=>{for(const [item,fn] of epChartCallbacks)if(item.isConnected)fn();else{epChartObserver?.unobserve(item);epChartCallbacks.delete(item);}});
        epChartThemeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','style','data-ep-large-type']});
      }
    });
  }
