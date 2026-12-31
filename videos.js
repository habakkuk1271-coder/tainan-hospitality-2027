'use strict';
(() => {
  const panel = document.getElementById('video');
  const root = document.getElementById('video-content');
  if (!panel || !root) return;
  const style = document.createElement('style');
  style.textContent = `.video-choices{display:grid;gap:10px;margin:18px 0}.video-choices button{font:inherit;text-align:left;cursor:pointer;border:1px solid #c8d5e2;background:#f4f6fa;color:#354e69;border-radius:10px;padding:14px 16px}.video-choices button:hover,.video-choices button[aria-pressed=true]{background:#dce5f0;border-color:#607c9c}.video-choices button:active{transform:translateY(2px)}.video-choices button:focus-visible{outline:3px solid #d69f52;outline-offset:2px}.video-choices small{display:block;margin-top:5px;font-size:.85em}.video-player{aspect-ratio:16/9;width:100%;background:#17232a;border-radius:10px;overflow:hidden}.video-player iframe{width:100%;height:100%;border:0}`;
  document.head.append(style);
  let loaded = false, pending = false;
  const observer = new MutationObserver(() => { if (!panel.hidden) load(); else { root.querySelector('iframe')?.remove(); loaded=false; } });
  observer.observe(panel, {attributes:true,attributeFilter:['hidden']});
  async function load() {
    if (loaded || pending) return;
    pending = true;
    try {
      const response = await fetch('videos.json?refresh=' + Date.now(), {cache:'no-store'});
      if (!response.ok) throw Error('load');
      const data = await response.json();
      if (!Array.isArray(data.videos) || !data.videos.every(v => v && typeof v.zh === 'string' && v.zh.trim() && typeof v.en === 'string' && v.en.trim() && /^[A-Za-z0-9_-]{11}$/.test(v.id))) throw Error('invalid');
      root.replaceChildren();
      if (!data.videos.length) { root.textContent='目前沒有影片 / No videos are currently available.'; loaded=true; return; }
      const label=document.createElement('p'); label.textContent='請選擇影片 / Select a video';
      const choices=document.createElement('div'); choices.className='video-choices';
      const player=document.createElement('div'); player.className='video-player'; player.hidden=true;
      data.videos.forEach(v=>{const button=document.createElement('button');button.type='button';button.setAttribute('aria-pressed','false');button.append(document.createTextNode(v.zh));const en=document.createElement('small');en.lang='en';en.textContent=v.en;button.append(en);button.addEventListener('click',()=>{choices.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));const frame=document.createElement('iframe');frame.src='https://www.youtube-nocookie.com/embed/'+v.id;frame.title=v.zh+' / '+v.en;frame.allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';frame.allowFullscreen=true;frame.referrerPolicy='strict-origin-when-cross-origin';player.replaceChildren(frame);player.hidden=false;});choices.append(button);});
      root.append(label,choices,player); loaded=true;
    } catch(e) {root.textContent='無法載入影片清單，請稍後重新整理。 / Unable to load the video list. Please refresh and try again.';}
    finally {pending=false;}
  }
  if (!panel.hidden) load();
})();
