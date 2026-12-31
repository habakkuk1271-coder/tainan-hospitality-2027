'use strict';
(() => {
  const target = document.getElementById('daily-announcements-content');
  if (!target) return;
  const style = document.createElement('style');
  style.textContent = `
    .daily-announcements{padding:16px 20px}
    .daily-announcements h2{margin:0 0 6px}
    .daily-announcements .report-meta{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:4px 16px}
    .daily-announcements .report-date{margin:3px 0;font-size:16px}
    .daily-announcements .report-count{margin:3px 0;font-weight:700;color:#704f30}
    .daily-announcements .report-navigation{display:flex;align-items:center;flex-wrap:wrap;gap:4px 14px}
    .daily-announcements .report-footer{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:4px 14px;margin-top:4px}
    .daily-announcements .report-item{padding:4px 0;overflow-wrap:anywhere}
    .daily-announcements .report-controls,.daily-announcements .report-numbers{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:6px 0}
    .daily-announcements button{font:inherit;color:#294d3d;background:#fff;border:1px solid #b6cabe;border-radius:9px;padding:9px 12px;min-height:44px;cursor:pointer}
    .daily-announcements button:hover{background:#edf5ee;border-color:#6e967a}
    .daily-announcements button:active{transform:translateY(2px);background:#dcecdf}
    .daily-announcements button:focus-visible{outline:3px solid #d69f52;outline-offset:2px}
    .daily-announcements button:disabled{opacity:.45;cursor:default;transform:none}
    .daily-announcements .report-numbers button{min-width:44px;padding:8px;background:#fff}
    .daily-announcements .report-numbers button.viewed{background:#e1ede2;border-color:#77977d}
    .daily-announcements .report-numbers button[aria-current=true]{background:#315f4d;color:#fff;border-color:#315f4d;font-weight:700}
    .daily-announcements .report-updated{font-weight:700;color:#7a4b17;background:#fff1d8;padding:8px 10px;border-radius:8px}
    .daily-announcements .report-time,.daily-announcements .report-hint{font-size:.88em;color:#526a60}
    .daily-announcements .report-all{font-weight:700}
  `;
  document.head.append(style);
  const dateKey = () => {
    const parts = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    const value = key => parts.find(part => part.type === key).value;
    return value('year')+'-'+value('month')+'-'+value('day');
  };
  let latest=null, active=false, lastDate=dateKey(), signature=null, index=0, expanded=false, viewed=new Set(), changed=false, failed=false;
  const element=(tag, text, className) => {const e=document.createElement(tag); if(text!==undefined)e.textContent=text; if(className)e.className=className; return e;};
  function message(zh,en){target.replaceChildren(element('p',zh+' / '+en));}
  function rerenderFocus(selector){render();const control=target.querySelector(selector);if(control&&!control.disabled)control.focus();else {const current=target.querySelector('.report-numbers [aria-current=true]');if(current)current.focus();}}
  function render(){
    const date=dateKey(); lastDate=date;
    const day=latest && latest.days && latest.days[date];
    if(!day){message(date+' 今日報告尚未發布',date+' Today’s announcements are not yet available');return;}
    if(!Array.isArray(day.items)||!day.items.length||!day.items.every(x=>x && typeof x.zh==='string'&&x.zh.trim()&&typeof x.en==='string'&&x.en.trim())){message('報告資料異常，無法確認最新內容','Unable to verify the latest announcements');return;}
    index=Math.min(index,day.items.length-1); viewed.add(index);
    const fragment=document.createDocumentFragment();
    if(changed)fragment.append(element('p','報告已更新 / Announcements updated','report-updated'));
    const meta=element('div',undefined,'report-meta');
    meta.append(element('h3','報告日期 / Date: '+date,'report-date'));
    meta.append(element('p', expanded ? '共 '+day.items.length+' 項 / '+day.items.length+' announcement'+(day.items.length===1?'':'s') : '第 '+(index+1)+' 項，共 '+day.items.length+' 項 / '+(index+1)+' of '+day.items.length,'report-count'));
    fragment.append(meta);
    const reportItem=(item) => {const div=element('div',undefined,'report-item');const zh=element('p',item.zh),en=element('p',item.en,'english');en.lang='en';div.append(zh,en);return div;};
    if(expanded){const list=document.createElement('ol');day.items.forEach(item=>{const li=document.createElement('li');li.append(reportItem(item));list.append(li);});fragment.append(list);}
    else fragment.append(reportItem(day.items[index]));
    const footer=element('div',undefined,'report-footer');
    if(day.items.length>1){
      if(!expanded){
        const navigation=element('div',undefined,'report-navigation');
        const controls=element('div',undefined,'report-controls');
        const previous=element('button','‹ 上一項 / Previous');previous.type='button';previous.className='report-previous';previous.disabled=index===0;
        previous.addEventListener('click',()=>{index--;rerenderFocus('.report-previous');});
        const next=element('button','下一項 / Next ›');next.type='button';next.className='report-next';next.disabled=index===day.items.length-1;
        next.addEventListener('click',()=>{index++;rerenderFocus('.report-next');});controls.append(previous,next);navigation.append(controls);
        const numbers=element('div',undefined,'report-numbers');numbers.setAttribute('aria-label','選擇報告項目 / Select an announcement');
        day.items.forEach((item,i)=>{const b=element('button',String(i+1),viewed.has(i)?'viewed':'');b.type='button';b.setAttribute('aria-label','第 '+(i+1)+' 項'+(viewed.has(i)?'，已顯示':'')+' / Announcement '+(i+1)+(viewed.has(i)?', displayed':''));if(i===index)b.setAttribute('aria-current','true');b.addEventListener('click',()=>{index=i;rerenderFocus('.report-numbers [aria-current=true]');});numbers.append(b);});
        navigation.append(numbers);fragment.append(navigation,element('p','已顯示的項目以顏色標示 / Displayed items are marked by color','report-hint'));
      }
      const toggle=element('button',expanded?'收合報告 / Collapse announcements':'查看全部 '+day.items.length+' 項報告 / View all '+day.items.length+' announcements','report-all');toggle.type='button';toggle.setAttribute('aria-expanded',String(expanded));toggle.addEventListener('click',()=>{expanded=!expanded;rerenderFocus('.report-all');});footer.append(toggle);
    }
    if(day.updatedAt){const time=new Date(day.updatedAt);if(!Number.isNaN(time.getTime())){const formatted=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(time);footer.append(element('p','更新時間 / Updated: '+formatted+' (Taiwan)','report-time'));}}
    fragment.append(footer);
    target.replaceChildren(fragment);
  }
  function apply(data){
    const date=dateKey(),day=data.days[date],nextSignature=JSON.stringify([date,day||null]);
    const didChange=signature!==null && signature!==nextSignature;
    latest=data;
    if(signature===null || didChange){index=0;expanded=false;viewed=new Set();changed=didChange;}
    const shouldRender=signature===null||didChange||failed;
    signature=nextSignature;failed=false;lastDate=date;
    if(shouldRender)render();
  }
  async function refresh(){
    if(active)return;active=true;
    try{const response=await fetch('announcements.json?refresh='+Date.now(),{cache:'no-store'});if(!response.ok)throw Error('load');const data=await response.json();if(!data||!data.days||typeof data.days!=='object'||Array.isArray(data.days))throw Error('invalid');apply(data);}
    catch(e){failed=true;message('無法確認最新報告，請稍後重新整理','Unable to confirm the latest announcements. Please refresh later.');}
    finally{active=false;}
  }
  function dateChanged(){if(dateKey()!==lastDate){if(latest)apply(latest);refresh();}}
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){dateChanged();refresh();}});
  setInterval(()=>{dateChanged();if(!document.hidden)refresh();},60000);
  function midnight(){const now=Date.now(),taipei=new Date(now+8*3600000),until=86400000-(taipei.getUTCHours()*3600000+taipei.getUTCMinutes()*60000+taipei.getUTCSeconds()*1000+taipei.getUTCMilliseconds());setTimeout(()=>{dateChanged();midnight();},until+25);}
  midnight();refresh();
})();

