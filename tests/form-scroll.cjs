const { chromium, webkit }=require('playwright');
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs');
const html=fs.readFileSync('index.html'), lookup=fs.readFileSync('lookup.js');
const server=http.createServer((req,res)=>{if(req.url.startsWith('/lookup.js')){res.setHeader('content-type','application/javascript');res.end(lookup);}else{res.setHeader('content-type','text/html; charset=UTF-8');res.end(html);}});
const mock='<html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0"><main style="height:2200px;padding:12px"><label>Draft <input name="draft"></label><p>Scrollable test form</p></main></body></html>';
async function setup(context, fake){
 let reads=0;
 await context.route('https://script.google.com/**',r=>{const u=new URL(r.request().url());return r.fulfill({contentType:'application/javascript',body:(u.searchParams.get('callback')||'callback')+'('+JSON.stringify({ok:true,countries:['Testland'],master:[],rows:[]})+');'});});
 if(fake)await context.route('https://docs.google.com/forms/**',r=>{reads++;return r.fulfill({contentType:'text/html',body:mock});});
 return ()=>reads;
}
async function layout(engine,viewport,base){
 const browser=await engine.launch({headless:true});
 try{
 const context=await browser.newContext({viewport,...(engine===webkit?{isMobile:true,hasTouch:true}:{})});
 const count=await setup(context,true);
 const page=await context.newPage();
 await page.goto(base,{waitUntil:'domcontentloaded'});
 assert.equal(await page.locator('#form iframe').count(),0);
 await page.locator('[data-panel="form"]').click();
 const iframe=page.frameLocator('#form iframe');
 await iframe.locator('input').fill('draft');
 assert.equal(count(),1);
 const metrics=await page.evaluate(()=>({vh:innerHeight,root:document.documentElement.scrollHeight,body:document.body.scrollHeight,slot:document.querySelector('#form-frame-slot').clientHeight,slotScroll:document.querySelector('#form-frame-slot').scrollHeight,frame:document.querySelector('#form iframe').clientHeight,width:document.documentElement.scrollWidth,vw:innerWidth,locked:document.documentElement.classList.contains('form-page-active')}));
 assert(metrics.locked&&metrics.root<=metrics.vh+2&&metrics.body<=metrics.vh+2&&metrics.slotScroll<=metrics.slot+2&&metrics.frame>=100&&metrics.width<=metrics.vw+2,JSON.stringify(metrics));
 const frame=page.frames().find(f=>f.url().startsWith('https://docs.google.com/forms/'));await frame.evaluate(()=>scrollTo(0,600));assert(await frame.evaluate(()=>scrollY>0));
 await page.locator('#form .back').click();await page.locator('#home').waitFor({state:'visible'});
 assert(!await page.evaluate(()=>document.documentElement.classList.contains('form-page-active')));
 await page.locator('[data-panel="form"]').click();assert.equal(await iframe.locator('input').inputValue(),'draft');assert.equal(count(),1);
 await page.locator('#form .back').click();await page.locator('#home [data-panel="hospitality-lookup"]').click();await page.locator('#hospitality-lookup [data-panel="lookup-overseas"]').click();await page.locator('#overseas-search select[name="country"]').waitFor({state:'visible'});
 console.log('LAYOUT PASS '+engine.name()+' '+viewport.width+'x'+viewport.height+' iframe '+metrics.frame+'px, no outer overflow; navigation, draft retention and lookup country mock passed');
 await context.close();
 }finally{await browser.close();}
}
async function genuine(base){
 const browser=await chromium.launch({headless:true});
 try{
 for(let i=1;i<=3;i++){
 const context=await browser.newContext({viewport:{width:390,height:844},locale:'en-US'});
 await setup(context,false);
 const page=await context.newPage();await page.goto(base+'#form',{waitUntil:'domcontentloaded'});
 const f=page.frameLocator('#form iframe');
 const q=(re)=>f.locator('[role="listitem"]').filter({hasText:re}).first();
 await q(/Last Name\s*\/\s*姓/i).locator('input').first().waitFor({timeout:30000});
 const last='TEST-SCROLL-20261230',first='QA-'+(i===3?'02':'01');
 const text=async(re,val)=>q(re).locator('input').first().fill(val);
 await text(/Last Name\s*\/\s*姓/i,last);
 await text(/First Name\s*\/\s*名/i,first);
 await text(/Church\s*\/\s*召會/i,'TEST ONLY - DO NOT USE');
 if(i===2){await text(/Last Name of Family Member/i,'TEST-FAMILY');await text(/First Name of Family Member/i,'TEST-PERSON');}
 await q(/Do You Need Transportation to the Airport/i).getByRole('radio').nth(i===3?1:0).click();
 await text(/Departure Flight Number/i,'TEST'+(900+i));
 const date=q(/Departure Date/i).locator('input[type="date"]');await date.fill('2027-02-25');
 const time=q(/Departure Flight Time/i).locator('input:not([type="hidden"])');
 await time.nth(0).fill('10');await time.nth(1).fill('30');
 await text(/Departure Airport/i,'TEST ONLY');
 await q(/Departure Terminal/i).getByRole('radio').nth(i===3?1:0).click();
 const submit=f.getByRole('button',{name:/^(Submit|提交|送出)$/i}).first();await submit.click();
 await f.getByText(/Your response has been recorded|已記錄|已提交|填寫完成|Thank you for/i).first().waitFor({timeout:30000});
 console.log('REAL SUBMISSION CONFIRMATION '+i+' '+last+' '+first);
 await context.close();
 }
 }finally{await browser.close();}
}
(async()=>{await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port+'/';try{for(const [engine,view] of [[chromium,{width:390,height:844}],[webkit,{width:390,height:844}],[webkit,{width:320,height:568}],[webkit,{width:768,height:1024}],[chromium,{width:1366,height:768}]])await layout(engine,view,base);await genuine(base);}finally{server.close();}})().catch(e=>{console.error('TEST FAILED: '+e.message);process.exitCode=1;server.close();});