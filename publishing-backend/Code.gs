const REPORT_CONFIG = Object.freeze({
  sheet:'報告事項', firstRow:6, blockRows:11, blocks:12, itemRows:8,
  repo:'habakkuk1271-coder/tainan-hospitality-2027', branch:'main', path:'announcements.json',
  publicUrl:'https://habakkuk1271-coder.github.io/tainan-hospitality-2027/announcements.json'
});
function installReportTrigger(){
  const ss=SpreadsheetApp.getActiveSpreadsheet();
  if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='handleReportEdit'))
    ScriptApp.newTrigger('handleReportEdit').forSpreadsheet(ss).onEdit().create();
}
function parseReportItems(rows){
  const items=[];
  rows.forEach((r,i)=>{
    const zh=String(r[0] == null ? '' : r[0]).trim(), en=String(r[1] == null ? '' : r[1]).trim();
    if(!zh&&!en)return;
    if(!zh||!en)throw Error('第 '+(i+1)+' 項需同時填寫中文及英文');
    const order=r[2]===''?i+1:Number(r[2]);
    if(!Number.isFinite(order))throw Error('第 '+(i+1)+' 項顯示順序有誤');
    items.push({zh:zh,en:en,order:order,row:i});
  });
  if(!items.length)throw Error('請至少填寫一則中英文報告');
  items.sort((a,b)=>a.order-b.order||a.row-b.row);
  return items.map(x=>({zh:x.zh,en:x.en}));
}
function handleReportEdit(e){
  if(e && e.range && e.range.getSheet().getName()==='影片發布') { handleVideoEdit(e); return; }
  if(!e||!e.range||e.range.getSheet().getName()!==REPORT_CONFIG.sheet||e.range.getNumRows()!==1||e.range.getNumColumns()!==1||e.value!=='TRUE')return;
  const row=e.range.getRow(),col=e.range.getColumn();
  if(col!==4||row<REPORT_CONFIG.firstRow||(row-REPORT_CONFIG.firstRow)%REPORT_CONFIG.blockRows!==0||row>=REPORT_CONFIG.firstRow+REPORT_CONFIG.blocks*REPORT_CONFIG.blockRows)return;
  const sh=e.range.getSheet(),lock=LockService.getScriptLock();
  if(!lock.tryLock(1000)){sh.getRange(row,7).setValue('忙碌中，請稍後再試');e.range.setValue(false);return;}
  let committed=false;
  try{
    sh.getRange(row,7).setValue('發布處理中');SpreadsheetApp.flush();
    const date=sh.getRange(row,2).getValue();
    if(!(date instanceof Date)||isNaN(date.getTime()))throw Error('請填寫有效的適用日期');
    const tz=e.source.getSpreadsheetTimeZone(),key=Utilities.formatDate(date,tz,'yyyy-MM-dd');
    for(let i=0;i<REPORT_CONFIG.blocks;i++){
      const other=REPORT_CONFIG.firstRow+i*REPORT_CONFIG.blockRows;if(other===row)continue;
      const d=sh.getRange(other,2).getValue();
      if(d instanceof Date&&!isNaN(d.getTime())&&Utilities.formatDate(d,tz,'yyyy-MM-dd')===key)throw Error('日期重複，請合併相同日期的報告');
    }
    const items=parseReportItems(sh.getRange(row+2,2,REPORT_CONFIG.itemRows,3).getValues());
    const token=PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
    if(!token)throw Error('尚未設定發布授權');
    const existing=githubRead(token);
    const updatedAt=new Date().toISOString();
    existing.data.days[key]={updatedAt:updatedAt,items:items};
    githubWrite(token,existing.sha,JSON.stringify(existing.data)+'\n');committed=true;
    const verified=githubRead(token);
    if(JSON.stringify(verified.data.days[key])!==JSON.stringify(existing.data.days[key]))throw Error('GitHub 寫入核對不一致');
    sh.getRange(row,7).setValue('已提交，等待網站更新');SpreadsheetApp.flush();
    if(!waitForPublic(key,updatedAt)){
      sh.getRange(row,7).setValue('已提交，網站尚未確認');
      return;
    }
    sh.getRange(row,7).setValue('發布完成');
    sh.getRange(row,8).setValue(Utilities.formatDate(new Date(),'Asia/Taipei','yyyy/MM/dd HH:mm:ss'));
  }catch(err){sh.getRange(row,7).setValue((committed?'已提交，確認失敗：':'失敗：')+String(err.message||err).slice(0,100));}
  finally{e.range.setValue(false);lock.releaseLock();}
}
function waitForPublic(key,updatedAt){
  for(let i=0;i<24;i++){
    try{
      const response=UrlFetchApp.fetch(REPORT_CONFIG.publicUrl+'?verify='+encodeURIComponent(updatedAt)+'-'+i,{muteHttpExceptions:true,headers:{'Cache-Control':'no-cache'}});
      if(response.getResponseCode()===200){const data=JSON.parse(response.getContentText());if(data.days&&data.days[key]&&data.days[key].updatedAt===updatedAt)return true;}
    }catch(e){}
    Utilities.sleep(5000);
  }
  return false;
}
function githubRead(token){
  const url='https://api.github.com/repos/'+REPORT_CONFIG.repo+'/contents/'+REPORT_CONFIG.path+'?ref='+encodeURIComponent(REPORT_CONFIG.branch);
  const response=UrlFetchApp.fetch(url,{headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},muteHttpExceptions:true});
  if(response.getResponseCode()!==200)throw Error('讀取 GitHub 失敗，HTTP '+response.getResponseCode());
  const file=JSON.parse(response.getContentText());
  const content=Utilities.newBlob(Utilities.base64Decode(String(file.content).replace(/\s/g,''))).getDataAsString('UTF-8');
  const data=JSON.parse(content);if(!data||!data.days||Array.isArray(data.days)||typeof data.days!=='object')throw Error('報告檔格式有誤');
  return {sha:file.sha,data:data};
}
function githubWrite(token,sha,content){
  const url='https://api.github.com/repos/'+REPORT_CONFIG.repo+'/contents/'+REPORT_CONFIG.path;
  const payload={message:'Publish daily announcements',branch:REPORT_CONFIG.branch,sha:sha,content:Utilities.base64Encode(content,Utilities.Charset.UTF_8)};
  const response=UrlFetchApp.fetch(url,{method:'put',headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},contentType:'application/json',payload:JSON.stringify(payload),muteHttpExceptions:true});
  if(response.getResponseCode()!==200)throw Error('寫入 GitHub 失敗，HTTP '+response.getResponseCode());
}
function testReportParsing(){
  const sample=parseReportItems([['中文一','English one',2],['中文二','English two',1],['','','']]);
  if(sample.length!==2||sample[0].zh!=='中文二')throw Error('排序測試失敗');
  let rejected=false;try{parseReportItems([['中文','',1]]);}catch(e){rejected=true;}
  if(!rejected)throw Error('缺少英文時應拒絕發布');console.log('中英文檢查與排序測試通過');
}

function videoItems(rows) {
  const out=[];
  rows.forEach((r,i)=>{
    const order=r[0], zh=String(r[1]||'').trim(), en=String(r[2]||'').trim(), url=String(r[3]||'').trim();
    if(!zh&&!en&&!url&&!order)return;
    if(!zh||!en||!url)throw Error('第 '+(i+5)+' 列請填寫中英文名稱及 YouTube 連結');
    const m=url.match(/^https?:\/\/(?:www\.)?(?:youtube\.com\/watch\?(?:[^#]*&)?v=|youtu\.be\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{11})(?:[?&#/].*)?$/);
    if(!m)throw Error('第 '+(i+5)+' 列 YouTube 連結格式有誤');
    const n=order===''?i+1:Number(order);if(!Number.isFinite(n))throw Error('第 '+(i+5)+' 列順序有誤');
    out.push({zh:zh,en:en,id:m[1],order:n,row:i});
  });
  out.sort((a,b)=>a.order-b.order||a.row-b.row);
  return out.map(v=>({zh:v.zh,en:v.en,id:v.id}));
}
function handleVideoEdit(e) {
  if(e.range.getA1Notation()!=='B3'||e.range.getNumRows()!==1||e.range.getNumColumns()!==1||e.value!=='TRUE')return;
  const sh=e.range.getSheet(), lock=LockService.getDocumentLock();
  if(!lock.tryLock(1000)){sh.getRange('C3').setValue('忙碌中，請稍後再試');e.range.setValue(false);return;}
  let committed=false;
  try {
    sh.getRange('C3').setValue('發布處理中');SpreadsheetApp.flush();
    const videos=videoItems(sh.getRange('A5:D100').getValues());
    const token=PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
    if(!token)throw Error('尚未設定發布授權');
    const url='https://api.github.com/repos/'+REPORT_CONFIG.repo+'/contents/videos.json';
    const headers={Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'};
    const existing=UrlFetchApp.fetch(url+'?ref='+encodeURIComponent(REPORT_CONFIG.branch),{headers:headers,muteHttpExceptions:true});
    if(existing.getResponseCode()!==200)throw Error('讀取影片清單失敗 HTTP '+existing.getResponseCode());
    const sha=JSON.parse(existing.getContentText()).sha;
    const data={updatedAt:new Date().toISOString(),videos:videos};
    const result=UrlFetchApp.fetch(url,{method:'put',headers:headers,contentType:'application/json',payload:JSON.stringify({message:'Publish history videos',branch:REPORT_CONFIG.branch,sha:sha,content:Utilities.base64Encode(JSON.stringify(data)+'\n',Utilities.Charset.UTF_8)}),muteHttpExceptions:true});
    if(result.getResponseCode()!==200)throw Error('寫入 GitHub 失敗 HTTP '+result.getResponseCode());
    committed=true;
    const verify=UrlFetchApp.fetch(url+'?ref='+encodeURIComponent(REPORT_CONFIG.branch),{headers:headers,muteHttpExceptions:true});
    if(verify.getResponseCode()!==200)throw Error('無法核對 GitHub');
    const file=JSON.parse(verify.getContentText());
    const actual=JSON.parse(Utilities.newBlob(Utilities.base64Decode(String(file.content).replace(/\s/g,''))).getDataAsString('UTF-8'));
    if(JSON.stringify(actual)!==JSON.stringify(data))throw Error('影片清單核對不一致');
    sh.getRange('C3').setValue('已提交，等待網站更新');SpreadsheetApp.flush();
    let visible=false;
    for(let i=0;i<24;i++){
      try{const page=UrlFetchApp.fetch('https://habakkuk1271-coder.github.io/tainan-hospitality-2027/videos.json?verify='+encodeURIComponent(data.updatedAt)+'-'+i,{muteHttpExceptions:true,headers:{'Cache-Control':'no-cache'}});if(page.getResponseCode()===200&&JSON.parse(page.getContentText()).updatedAt===data.updatedAt){visible=true;break;}}catch(ignore){}
      Utilities.sleep(5000);
    }
    sh.getRange('C3').setValue(visible?'發布完成':'已提交，網站尚未確認');sh.getRange('D3').setValue(Utilities.formatDate(new Date(),'Asia/Taipei','yyyy/MM/dd HH:mm:ss'));
  } catch(err) {sh.getRange('C3').setValue((committed?'已提交，確認失敗：':'失敗：')+String(err.message||err).slice(0,100));}
  finally {e.range.setValue(false);lock.releaseLock();}
}
