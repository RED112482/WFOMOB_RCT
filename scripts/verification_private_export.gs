/**
 * RCT private observation export. Install in a standalone Google Apps Script
 * project under an account with authorized read access to the three sources.
 * Set script properties RCT_TEXT_ID, RCT_WEB_ID, RCT_FORM_ID to spreadsheet IDs.
 * No source IDs, raw messages, personal identifiers or rescue narratives are
 * stored in GitHub. Output remains in the owner's private Google Drive.
 */
function collectRCTObservations(){
  const props=PropertiesService.getScriptProperties();
  const specs=[
    {key:'RCT_TEXT_ID',tab:'2025',source:'text',width:4},
    {key:'RCT_WEB_ID',tab:'Rip Flags',source:'website',width:3},
    {key:'RCT_FORM_ID',tab:'Form Responses 1',source:'lifeguard',width:5}
  ];
  const output={schema:1,generated:new Date().toISOString(),timeZone:'America/Chicago',sources:[],observations:[]};
  for(const spec of specs){
    const id=props.getProperty(spec.key);if(!id)throw new Error('Missing script property '+spec.key);
    const book=SpreadsheetApp.openById(id);
    if(book.getSpreadsheetTimeZone()!=='America/Chicago')throw new Error('Unexpected source timezone');
    const tabs=spec.source==='lifeguard'?book.getSheets().filter(s=>s.getName()===spec.tab||/^20(18|19|2[0-9])$/.test(s.getName())):[book.getSheetByName(spec.tab)];
    for(const tab of tabs){
      if(!tab)throw new Error('Missing source tab '+spec.tab);
      const rows=tab.getRange(1,1,Math.max(1,tab.getLastRow()),spec.width).getDisplayValues();
      const expected=spec.source==='text'?['Timestamp','FromNumber','Beach','Flags']:spec.source==='website'?['Last Updated','Location','Current Flags']:['Timestamp','What beach are you reporting from?','What color flag are you flying today?','Are rip currents present today?','If present, what is the strength of the rip currents?'];
      if(expected.some((h,i)=>rows[0][i]!==h))throw new Error('Unexpected headers in '+spec.source+' / '+tab.getName());
      let n=0;
      for(const row of rows.slice(1)){
        const rawTime=row[0],beach=spec.source==='text'?row[2]:row[1],flag=spec.source==='text'?row[3]:row[2];
        if(!rawTime||!beach)continue;
        // Allow only known geography and controlled categories; do not export free text.
        const names=['Dauphin Island','Fort Morgan','Gulf Shores','Orange Beach','Perdido Key','Pensacola Beach','Navarre Beach','Fort Walton Beach','Okaloosa Island','Destin'];
        const beaches=beach.split(',').map(x=>x.trim()).filter(x=>names.includes(x));
        if(!beaches.length)continue;
        const flags=['Green','Yellow','Red','Single Red','Double Red','Yellow + Purple','Green + Purple','Red + Purple','Purple'];
        const safeFlag=flags.includes(flag.trim())?flag.trim():null;
        const presence=spec.source==='lifeguard'&&['Yes','No'].includes(row[3])?row[3]:null;
        const strength=spec.source==='lifeguard'&&['Weak','Moderate','Strong'].includes(row[4])?row[4]:null;
        if(!/^([0-9]{1,2}\/[0-9]{1,2}\/[0-9]{2,4}(?:\s+[0-9:]+(?:\s*[AP]M)?)?|[A-Za-z]+\s+[0-9]{1,2}(?:,\s*[0-9:]+\s*[AP]M)?)$/i.test(rawTime.trim()))continue;
        output.observations.push({source:spec.source,rawTime:rawTime.trim(),beaches,flag:safeFlag,presence,strength});n++;
      }
      output.sources.push({source:spec.source,tab:tab.getName(),rows:n});
    }
  }
  return output;
}
function exportRCTObservations(){
  const props=PropertiesService.getScriptProperties();
  const output=collectRCTObservations();
  const json=JSON.stringify(output);
  let file;const existing=props.getProperty('RCT_PRIVATE_EXPORT_ID');
  if(existing){file=DriveApp.getFileById(existing);file.setContent(json)}
  else{file=DriveApp.createFile('RCT-private-observations.json',json,MimeType.PLAIN_TEXT);props.setProperty('RCT_PRIVATE_EXPORT_ID',file.getId())}
  console.log('Private export updated: '+output.observations.length+' rows. Download the JSON from your own Drive.');
  return {rows:output.observations.length,generated:output.generated};
}
function installRCTHourlyExport(){
  for(const trigger of ScriptApp.getProjectTriggers())if(trigger.getHandlerFunction()==='exportRCTObservations')ScriptApp.deleteTrigger(trigger);
  ScriptApp.newTrigger('exportRCTObservations').timeBased().everyHours(1).create();
}

/** Private, authenticated Apps Script web app. Deploy ONLY as the user accessing
 * the app, and restrict access to yourself or approved organization users.
 * Never deploy as owner with anonymous access. No public JSON endpoint.
 */
function doGet(){
  return HtmlService.createHtmlOutputFromFile('Verification').setTitle('RCT · Private Verification');
}
function getRCTPrivateObservations(){
  // Read as the signed-in executing user. Source spreadsheet ACLs still apply.
  // No raw message, source ID, contact, or narrative leaves Apps Script.
  return collectRCTObservations();
}
function setupRCTPrivateExport(){
  const result=exportRCTObservations();
  installRCTHourlyExport();
  return result;
}
