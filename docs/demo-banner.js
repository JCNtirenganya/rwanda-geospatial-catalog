(function(){
  const d=document.getElementById("demo"),h=document.querySelector(".top");
  const size=()=>document.documentElement.style.setProperty("--top",((d.hidden?0:d.offsetHeight)+h.offsetHeight)+"px");
  new ResizeObserver(size).observe(d);new ResizeObserver(size).observe(h);addEventListener("resize",size);size();
  d.addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;
    if(b.id==="dx"){d.hidden=true;size()}
    else if(b.id==="dr"){if(b.dataset.sure){window.resetDemo()}else{b.dataset.sure=1;b.textContent="Click again to reset";setTimeout(()=>{delete b.dataset.sure;b.textContent="Reset demo"},3000)}}});
})();
