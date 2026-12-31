'use strict';
(() => {
  const targets = [document.getElementById('daily-announcements-content'), document.getElementById('announcements-detail-content')].filter(Boolean);
  const dateKey = () => {const a=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const v=k=>a.find(x=>x.type===k).value;return v('year')+'-'+v('month')+'-'+v('day');};
  let latest = null, active = false, lastDate = dateKey();
  const message = (zh,en) => targets.forEach(target => {const p=document.createElement('p'); p.textContent=zh+' / '+en; target.replaceChildren(p);});
  function render() {
    const date=dateKey(); lastDate=date;
    const day=latest && latest.days && latest.days[date];
    if(!day) return message(date+' 今日報告尚未發布',date+' Today’s announcements are not yet available');
    if(!Array.isArray(day.items) || !day.items.every(x=>typeof x.zh==='string' && x.zh.trim() && typeof x.en==='string' && x.en.trim())) return message('報告資料異常，無法確認最新內容','Unable to verify the latest announcements');
    targets.forEach(target=>{
      const fragment=document.createDocumentFragment(), heading=document.createElement('h3');
      heading.textContent=date+' 重要報告 / Important Announcements';fragment.append(heading);
      const list=document.createElement('ol');
      day.items.forEach(item=>{const li=document.createElement('li'),zh=document.createElement('p'),en=document.createElement('p');zh.textContent=item.zh;en.textContent=item.en;en.lang='en';en.className='english';li.append(zh,en);list.append(li);});
      fragment.append(list); if(day.updatedAt){const time=document.createElement('p');const formatted=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(day.updatedAt));time.textContent='更新時間 / Updated: '+formatted+' (Taiwan)';fragment.append(time);} target.replaceChildren(fragment);
    });
  }
  async function refresh(){
    if(active)return; active=true;
    try{
      const response=await fetch('announcements.json?refresh='+Date.now(),{cache:'no-store'});if(!response.ok)throw Error('load');
      const data=await response.json();if(!data || typeof data.days!=='object' || Array.isArray(data.days) || data.days===null)throw Error('invalid');
      latest=data;render();
    }catch(e){latest=null;message('無法確認最新報告，請稍後重新整理','Unable to confirm the latest announcements. Please refresh later.');}
    finally{active=false;}
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
  setInterval(()=>{if(dateKey()!==lastDate){lastDate=dateKey();if(latest)render();refresh();}else if(!document.hidden)refresh();},60000);
  function midnight(){const now=Date.now(), taipei=new Date(now+8*3600000), until=86400000-(taipei.getUTCHours()*3600000+taipei.getUTCMinutes()*60000+taipei.getUTCSeconds()*1000+taipei.getUTCMilliseconds());setTimeout(()=>{if(latest)render();refresh();midnight();},until+25);}
  midnight();refresh();
})();
