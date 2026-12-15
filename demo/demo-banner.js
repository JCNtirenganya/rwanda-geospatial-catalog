(function(){
  const h=document.querySelector(".top"), d=document.getElementById("demo");
  if(!h)return;
  const size=()=>{
    const extra=(d && !d.hidden ? d.offsetHeight : 0);
    document.documentElement.style.setProperty("--top",(extra+h.offsetHeight)+"px");
  };
  new ResizeObserver(size).observe(h);
  if(d)new ResizeObserver(size).observe(d);
  addEventListener("resize",size);
  size();
  if(d)d.addEventListener("click",e=>{
    const b=e.target.closest("button");
    if(!b)return;
    if(b.id==="dx"){d.hidden=true;size()}
    else if(b.id==="dr"){
      if(b.dataset.sure){window.resetDemo()}
      else{b.dataset.sure=1;b.textContent="Click again to reset";setTimeout(()=>{delete b.dataset.sure;b.textContent="Reset demo"},3000)}
    }
  });
})();
