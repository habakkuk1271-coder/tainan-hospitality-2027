const { chromium }=require('playwright');
const assert=require('node:assert/strict');
const SITE='https://habakkuk1271-coder.github.io/tainan-hospitality-2027/#form';
const MARK='TEST-LOAD-20261230-30', N=30;
const ready=[], postEvents=[], statuses=[];
const format=i=>String(i).padStart(2,'0');
async function prepare(browser,i){
 const context=await browser.newContext({viewport:{width:390,height:844},locale:'en-US'});
 // Avoid generating unrelated traffic to the live hospitality lookup service.
 await context.route('https://script.google.com/**',r=>{const u=new URL(r.request().url());return r.fulfill({contentType:'application/javascript',body:(u.searchParams.get('callback')||'callback')+'('+JSON.stringify({ok:true,countries:[],master:[],rows:[]})+');'});});
 const page=await context.newPage();
 page.setDefaultTimeout(45000);
 page.on('request',r=>{if(r.method()==='POST'&&r.url().includes('/formResponse'))postEvents.push({i,time:Date.now()});});
 page.on('response',r=>{if(r.request().method()==='POST'&&r.url().includes('/formResponse'))statuses.push({i,status:r.status()});});
 await page.goto(SITE,{waitUntil:'domcontentloaded',timeout:60000});
 const f=page.frameLocator('#form iframe');
 const q=re=>f.locator('[role="listitem"]').filter({hasText:re}).first();
 await q(/Last Name\s*\/\s*姓/i).locator('input').first().waitFor({timeout:60000});
 const fill=async(re,val)=>q(re).locator('input').first().fill(val);
 const id=format(i),even=i%2===0;
 await fill(/Last Name\s*\/\s*姓/i,MARK);
 await fill(/First Name\s*\/\s*名/i,'CASE-'+id);
 await fill(/Church\s*\/\s*召會/i,'TEST ONLY - DO NOT USE');
 if(even){await fill(/Last Name of Family Member/i,'TEST-FAMILY-'+id);await fill(/First Name of Family Member/i,'TEST-PERSON-'+id);}
 await q(/Do You Need Transportation to the Airport/i).getByRole('radio').nth(even?1:0).click();
 await fill(/Departure Flight Number/i,'TEST'+(700+i));
 await q(/Departure Date/i).locator('input[type="date"]').fill(even?'2027-02-24':'2027-02-25');
 const time=q(/Departure Flight Time/i).locator('input:not([type="hidden"])');
 await time.nth(0).fill(even?'11':'10');await time.nth(1).fill(even?'45':'30');
 await fill(/Departure Airport/i,'TEST ONLY '+id);
 await q(/Departure Terminal/i).getByRole('radio').nth(even?1:0).click();
 const submit=f.getByRole('button',{name:/^(Submit|提交|送出)$/i}).first();
 await submit.scrollIntoViewIfNeeded();
 assert(await submit.isEnabled());
 ready.push({i,context,f,submit});
 console.log('READY '+id);
}
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
 // Populate all 30 independent browser sessions first; no submit until all are ready.
 for(let start=1;start<=N;start+=5){
   const batch=await Promise.allSettled(Array.from({length:Math.min(5,N-start+1)},(_,j)=>prepare(browser,start+j)));
   if(batch.some(r=>r.status==='rejected'))throw new Error('PREPARATION FAILED, no submissions initiated: '+batch.filter(r=>r.status==='rejected').map(r=>r.reason.message).join(' | '));
 }
 assert.equal(ready.length,N);
 console.log('BARRIER RELEASE '+N+' '+new Date().toISOString());
 const start=Date.now();
 const results=await Promise.allSettled(ready.map(async ({i,f,submit})=>{
   const id=format(i),begin=Date.now();
   console.log('CLICK '+id+' +'+(begin-start)+'ms');
   await submit.click({timeout:60000});
   await f.getByText(/Your response has been recorded|已記錄|已提交|填寫完成|Thank you for/i).first().waitFor({timeout:60000});
   const ms=Date.now()-begin;
   console.log('CONFIRMED '+id+' '+ms+'ms');
   return {i,ms};
 }));
 const success=results.filter(r=>r.status==='fulfilled').map(r=>r.value);
 const failed=results.flatMap((r,j)=>r.status==='rejected'?[{i:ready[j].i,error:String(r.reason.message).slice(0,400)}]:[]);
 const sorted=success.map(r=>r.ms).sort((a,b)=>a-b);
 const times=postEvents.map(r=>r.time);
 console.log('SUMMARY '+JSON.stringify({count:N,confirmed:success.length,failed,uniquePostSessions:new Set(postEvents.map(r=>r.i)).size,postCount:postEvents.length,postSpreadMs:times.length?Math.max(...times)-Math.min(...times):null,statuses,p50Ms:sorted.length?sorted[Math.ceil(sorted.length*.5)-1]:null,p95Ms:sorted.length?sorted[Math.ceil(sorted.length*.95)-1]:null,maxMs:sorted.at(-1)}));
 assert.equal(success.length,N,'Some sessions did not display a real confirmation. Do not retry blindly.');
 assert.equal(new Set(postEvents.map(r=>r.i)).size,N,'Missing submission POST observations.');
 assert.equal(postEvents.length,N,'Unexpected repeated submission POSTs.');
 }finally{await browser.close();}
})().catch(e=>{console.error('STRESS FAILED: '+e.message);process.exitCode=1;});