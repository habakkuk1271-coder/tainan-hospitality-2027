'use strict';
// Set to the deployed Apps Script web app URL after deployment.
const HOSPITALITY_API_URL = 'https://script.google.com/macros/s/AKfycbyKFRFS-2QIXTU-aRxW_bDiZU1YRi5BVbNYYpy3PFsffAASxwqpL9Mp1zdPGCScavbd/exec';
const districtNames = ['一','二','三','四','五','六','七','八','九','十','十一','十二','十三','十四','十五','十六','十七','十八','十九'];
let lookupSeq = 0;
function apiRequest(parameters) {
  return new Promise((resolve, reject) => {
    if (!HOSPITALITY_API_URL) { reject(Error('not configured')); return; }
    const callback = 'hospitalityResult' + (++lookupSeq) + '_' + Date.now();
    const tag = document.createElement('script');
    const timeout = setTimeout(() => { cleanup(); reject(Error('timeout')); }, 45000);
    function cleanup() { clearTimeout(timeout); tag.remove(); delete window[callback]; }
    window[callback] = payload => { cleanup(); payload.ok ? resolve(payload) : reject(Error('query failed')); };
    tag.onerror = () => { cleanup(); reject(Error('network')); };
    const query = new URLSearchParams({...parameters, callback});
    tag.src = HOSPITALITY_API_URL + '?' + query.toString();
    document.head.appendChild(tag);
  });
}
const overseasForm = document.getElementById('overseas-search');
const localForm = document.getElementById('local-search');
const countrySelect = overseasForm.elements.country;
const districtSelect = localForm.elements.district;
districtNames.forEach((d,i) => districtSelect.add(new Option(d+'大區 / District '+(i+1),d)));
function label(container, zh, en, value) {
  const p=document.createElement('p');
  const strong=document.createElement('strong'); strong.textContent=zh+' / '+en+'：';
  p.append(strong,document.createTextNode(value || '—')); container.append(p);
}
function status(container,zh,en){container.replaceChildren();const p=document.createElement('p');p.textContent=zh+' / '+en;container.append(p);}
function countryLoad(){
  if(countrySelect.dataset.loaded || countrySelect.dataset.loading)return;
  countrySelect.dataset.loading='1';
  apiRequest({action:'countries'}).then(data=>{data.countries.forEach(c=>countrySelect.add(new Option(c,c)));countrySelect.dataset.loaded='1';})
    .catch(()=>status(document.getElementById('overseas-results'),'載入失敗，請重試','Unable to load. Please try again.'))
    .finally(()=>{delete countrySelect.dataset.loading;});
}
document.querySelector('[data-panel="lookup-overseas"]').addEventListener('click',countryLoad);
if (location.hash === '#lookup-overseas') countryLoad();
overseasForm.addEventListener('submit',async e=>{
  e.preventDefault(); const out=document.getElementById('overseas-results');status(out,'查詢中','Searching');
  const f=new FormData(overseasForm);
  try {const data=await apiRequest({action:'overseas',country:f.get('country'),church:f.get('church'),last:f.get('last'),first:f.get('first')});out.replaceChildren();
    if(!data.results.length){status(out,'查無結果','No results found');return;}
    data.results.forEach(r=>{const section=document.createElement('section');section.className='lookup-result';label(section,'接待家','Hospitality Host',r.contact);label(section,'接待大區','Hospitality District',r.district+'大區 / District '+(districtNames.indexOf(r.district)+1));label(section,'聯絡電話','Phone Number',r.phone);out.append(section);});
  } catch(err){status(out,'查詢失敗，請重試','Search failed. Please try again.');}
});
function normalizeGroup(s){return String(s||'').normalize('NFKC').toLocaleLowerCase().replace(/\s+/g,'');}
const hostCollator = new Intl.Collator('zh-Hant-u-co-stroke', {numeric:true});
function hostSortName(value){
 const s=String(value||'').normalize('NFKC').trim();
 const parenthesized=s.match(/(?:之家|弟兄家|姊妹家|姐妹家)\s*\(([^)]+)\)/);
 if(parenthesized)return parenthesized[1].trim();
 return s.replace(/^[^\p{L}]+/u,'').trim();
}
function cityGroup(country,church){let c=normalizeGroup(church),n=normalizeGroup(country);if((n==='usa'||n==='unitedstates'||n==='unitedstatesofamerica')&&(c==='newyorkcity'||c==='newyork'))c='newyork';return n+'|'+c;}
function personNode(person,details){const p=document.createElement('p');const name=[person.last,person.first].filter(Boolean).join(' ');const gender=String(person.gender||'').trim().toUpperCase();const designation=(gender==='M'||gender==='B')?'B':(gender==='F'||gender==='S')?'S':'';p.textContent=name+([designation,person.country].filter(Boolean).length ? '（'+[designation,person.country].filter(Boolean).join(' · ')+'）' : '');if(details){label(p,'國家','Country',person.country);label(p,'召會','Church',person.church);label(p,'性別','Gender',person.gender);label(p,'年齡','Age',person.age);}return p;}
localForm.addEventListener('submit',async e=>{
 e.preventDefault();const out=document.getElementById('local-results');status(out,'查詢中','Searching');const f=new FormData(localForm),name=String(f.get('name')||'').trim();
 try{const data=await apiRequest({action:'local',district:f.get('district'),name});out.replaceChildren();if(!data.results.length){status(out,'查無結果','No results found');return;}
 if(name){data.results.forEach(r=>{const section=document.createElement('section');section.className='lookup-result';label(section,'姓名','Name',[r.last,r.first].filter(Boolean).join(' '));label(section,'國家','Country',r.country);label(section,'召會','Church',r.church);label(section,'性別','Gender',r.gender);label(section,'年齡','Age',r.age);out.append(section);});}
 else{
  const churches=new Map(),hosts=new Map();
  data.results.forEach(r=>{
   const churchKey=r.groupKey || cityGroup(r.country,r.church);
   if(!churches.has(churchKey))churches.set(churchKey,{country:r.country,church:r.church,count:0});
   churches.get(churchKey).count++;
   const hostKey=r.contactKey || normalizeGroup(r.contact);
   if(!hosts.has(hostKey))hosts.set(hostKey,{name:r.contact,people:[]});
   hosts.get(hostKey).people.push(r);
  });
  const summary=document.createElement('p');
  summary.textContent=Array.from(churches.values(),g=>g.country+' · '+g.church+'（'+g.count+' 人 / '+g.count+' '+(g.count===1?'person':'people')+'）').join('； ');
  [...hosts.values()].sort((a,b)=>{
   if(!a.name)return 1;if(!b.name)return -1;
   return hostCollator.compare(hostSortName(a.name),hostSortName(b.name));
  }).forEach(g=>{const section=document.createElement('section');section.className='lookup-result';const h=document.createElement('h3');h.textContent=g.name || '—';section.append(h);g.people.forEach(r=>section.append(personNode(r,false)));out.append(section);});
  out.append(summary);
 }
 }catch(err){status(out,'查詢失敗，請重試','Search failed. Please try again.');}
});
