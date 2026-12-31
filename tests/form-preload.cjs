const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const server=http.createServer((req,res)=>{
 const name=new URL(req.url,'http://localhost').pathname.replace(/^\/+/,'')||'index.html';
 const file=path.resolve(name);
 if(!file.startsWith(process.cwd()+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
 const types={'.html':'text/html; charset=UTF-8','.js':'application/javascript; charset=UTF-8','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2'};
 res.setHeader('content-type',types[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));
});
const mock='<html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0"><main style="height:2200px;padding:12px"><label>Draft <input name="draft"></label></main></body></html>';
async function setup(context,{fake=true,wait=1200}={}){
 const events=[],clock=Date.now;
 await context.route('https://script.google.com/**',async r=>{
  const u=new URL(r.request().url());events.push({kind:u.searchParams.get('action'),at:clock()});
  await delay(2500);await r.fulfill({contentType:'application/javascript',body:u.searchParams.get('callback')+'('+JSON.stringify({ok:true,countries:['Testland'],master:[],rows:[]})+');'});
 });
 await context.route('**/announcements.json?*',async r=>{
  events.push({kind:'announcement',at:clock()});await delay(2500);
  const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  await r.fulfill({contentType:'application/json',body:JSON.stringify({days:{[date]:{items:[{zh:'測試公告',en:'Test announcement'}]}}})});
 });
 await context.route('https://docs.google.com/forms/**',async r=>{
  if(r.request().isNavigationRequest()&&r.request().url().includes('/viewform'))events.push({kind:'form',at:clock()});
  if(fake){await delay(wait);return r.fulfill({contentType:'text/html',body:mock});}
  // Real form is loaded read-only; never interact with submit.
  return r.continue();
 });
 return events;
}
async function metrics(page){
 const m=await page.evaluate(()=>({root:document.documentElement.scrollHeight,body:document.body.scrollHeight,vh:innerHeight,slot:document.querySelector('#form-frame-slot').clientHeight,slotScroll:document.querySelector('#form-frame-slot').scrollHeight,frame:document.querySelector('#form iframe').clientHeight,locked:document.documentElement.classList.contains('form-page-active')}));
 assert(m.locked&&m.root<=m.vh+2&&m.body<=m.vh+2&&m.slotScroll<=m.slot+2&&m.frame>=100,JSON.stringify(m));return m;
}
async function homeTest(engine,viewport,base,{fake=true}={}){
 const browser=await engine.launch({headless:true});
 try{
  const context=await browser.newContext({viewport,locale:'en-US',...(engine===webkit&&viewport.width<600?{isMobile:true,hasTouch:true}:{})});
  const events=await setup(context,{fake});
  const page=await context.newPage();const start=Date.now();
  await page.goto(base+'#home',{waitUntil:'domcontentloaded'});
  await page.locator('#home').waitFor({state:'visible'});
  assert(!await page.evaluate(()=>document.documentElement.classList.contains('form-page-active')));
  const f=page.frameLocator('#form iframe');
  const field=fake?f.locator('input[name=draft]'):f.locator('[role=listitem]').filter({hasText:/Last Name\s*\/\s*姓/i}).first().locator('input').first();
  await field.waitFor({state:'attached',timeout:45000});
  await page.locator('#form-loading').evaluate(n=>n.hidden).then(async hidden=>{if(!hidden)await page.waitForFunction(()=>document.getElementById('form-loading').hidden,{timeout:45000});});
  assert(await page.locator('#form').evaluate(n=>n.hidden));
  const ready=Date.now()-start;
  assert.equal(events.filter(x=>x.kind==='form').length,1,'iframe should load before the first click');
  const form=events.find(x=>x.kind==='form');
  for(const kind of ['countries','snapshot','announcement']){const e=events.find(x=>x.kind===kind);assert(e&&e.at<=form.at,kind+' must start before background form');}
  const clickStart=Date.now();
  await page.locator('#home [data-panel=form]').click();
  await field.waitFor({state:'visible',timeout:10000});const clickMs=Date.now()-clickStart;
  assert.equal(events.filter(x=>x.kind==='form').length,1);
  await metrics(page);
  if(fake){
   await field.fill('retained draft');
   await page.locator('#form .back').click();
   assert(!await page.evaluate(()=>document.documentElement.classList.contains('form-page-active')));
   await page.locator('#daily-announcements-content').getByText('Test announcement').waitFor({state:'visible',timeout:10000});
   await page.locator('#home [data-panel=hospitality-lookup]').click();
   await page.locator('#hospitality-lookup [data-panel=lookup-overseas]').click();
   await page.locator('select[name=country] option[value=Testland]').waitFor({state:'attached',timeout:10000});
   await page.locator('#lookup-overseas .return-lookup').click();
   await page.locator('#hospitality-lookup .back').click();
   await page.locator('#home [data-panel=form]').click();
   assert.equal(await field.inputValue(),'retained draft');assert.equal(events.filter(x=>x.kind==='form').length,1);await metrics(page);
  }
  console.log('PRELOAD PASS '+engine.name()+' '+viewport.width+'x'+viewport.height+' '+(fake?'mock':'real Google')+' home-to-ready='+ready+'ms click-to-visible='+clickMs+'ms requests='+events.map(x=>x.kind).join(','));
  await context.close();
 }finally{await browser.close();}
}
async function earlyAndDirect(base){
 const browser=await chromium.launch({headless:true});
 try{
 for(const hash of ['#home','#form','#hospitality-lookup']){
  const ctx=await browser.newContext({viewport:{width:390,height:844}});
  const events=await setup(ctx,{fake:true,wait:2000});
  const p=await ctx.newPage();await p.goto(base+hash,{waitUntil:'domcontentloaded'});
  if(hash==='#hospitality-lookup'){assert.equal(await p.locator('#form iframe').count(),0);await p.locator('#hospitality-lookup .back').click();await p.locator('#form iframe').waitFor({state:'attached'});}
  if(hash!=='#form')await p.locator('#home [data-panel=form]').click();
  await p.locator('#form-loading').waitFor({state:'visible',timeout:1000});
  await p.frameLocator('#form iframe').locator('input[name=draft]').waitFor({state:'visible',timeout:15000});
  await p.locator('#form-loading').waitFor({state:'hidden'});assert.equal(events.filter(x=>x.kind==='form').length,1);
  await metrics(p);console.log('EARLY/DIRECT PASS '+hash);await ctx.close();
 }
 }finally{await browser.close();}
}
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port+'/';try{
 await homeTest(chromium,{width:390,height:844},base);
 await homeTest(webkit,{width:390,height:844},base);
 await homeTest(webkit,{width:320,height:568},base);
 await homeTest(chromium,{width:1366,height:768},base);
 await earlyAndDirect(base);
 await homeTest(chromium,{width:390,height:844},base,{fake:false});
 await homeTest(webkit,{width:390,height:844},base,{fake:false});
 }finally{server.close();}
})().catch(e=>{console.error('TEST FAILED: '+e.stack);process.exitCode=1;server.close();});