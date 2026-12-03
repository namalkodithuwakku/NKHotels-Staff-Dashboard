/**
 * Staged read-only migration export. Install alongside existing Calendar Engine.
 * Explicit property and expected years required. Never sends or logs guest data.
 */
function exportNKHFullCalendarForReview(spreadsheetId, expectedYears) {
  var ss=SpreadsheetApp.openById(spreadsheetId);
  var actual=ss.getSheets().map(function(s){return s.getName();}).filter(function(n){return /^\d{4}$/.test(n);}).sort();
  var expected=expectedYears.map(String).sort();
  if(!actual.length || JSON.stringify(actual)!==JSON.stringify(expected)) throw new Error("Year manifest mismatch");
  var result={schemaVersion:1,exportedAt:new Date().toISOString(),years:[],warnings:[]};
  actual.forEach(function(year){
    var sheet=ss.getSheetByName(year);
    var range=sheet.getDataRange();
    var parsed=parseCalendarSheet_(sheet,Number(year),null);
    if(!parsed || !Array.isArray(parsed.rooms)||!parsed.rooms.length||!Array.isArray(parsed.reservations))throw new Error("Invalid calendar year "+year);
    // Preserve raw cells and notes for independent reconciliation of parser output.
    result.years.push({year:year,rooms:parsed.rooms,reservations:parsed.reservations,raw:{values:range.getDisplayValues(),notes:range.getNotes(),backgrounds:range.getBackgrounds()}});
  });
  return result;
}
/**
 * Fetch a pending database projection into memory. No spreadsheet writes.
 * Use a separately authorized worker key, never a browser token.
 */
function fetchNKHProjectionForReview(propertyId){
  var props=PropertiesService.getScriptProperties();
  var endpoint=props.getProperty("NKH_PROJECTION_ENDPOINT");
  var key=props.getProperty("NKH_PROJECTION_WORKER_KEY");
  if(!endpoint||!/^https:\/\//.test(endpoint)||!key)throw new Error("Projection settings missing");
  var response=UrlFetchApp.fetch(endpoint,{method:"post",contentType:"application/json",headers:{Authorization:"Bearer "+key},payload:JSON.stringify({action:"snapshot",propertyId:propertyId}),muteHttpExceptions:true});
  var data=JSON.parse(response.getContentText());
  if(response.getResponseCode()!==200||data.success!==true)throw new Error("Projection snapshot unavailable");
  if(data.snapshot&&String(data.snapshot.propertyId)!==String(propertyId))throw new Error("Property mismatch");
  return data.snapshot;
}

/**
 * Non-destructive projection to dedicated database mirror tabs, not legacy calendar cells.
 * One Apps Script project must own all projection writes. Explicit destination mapping.
 */
function runNKHDatabaseMirror(propertyId) {
  var props=PropertiesService.getScriptProperties();
  if(props.getProperty("NKH_DATABASE_MIRROR_ENABLED")!=="true")throw new Error("Mirror disabled");
  var mapping=JSON.parse(props.getProperty("NKH_PROJECTION_DESTINATIONS")||"{}");
  if(!Object.prototype.hasOwnProperty.call(mapping,propertyId)||typeof mapping[propertyId]!=="string")throw new Error("Destination not configured");
  var lock=LockService.getScriptLock();
  if(!lock.tryLock(1000))throw new Error("Projection worker busy");
  try {
    var snapshot=fetchNKHProjectionForReview(propertyId);
    if(!snapshot)return {success:true,pending:false};
    if(!Array.isArray(snapshot.rooms)||!Array.isArray(snapshot.bookings)||!/^\d+$/.test(String(snapshot.revision)))throw new Error("Invalid snapshot");
    var ss=SpreadsheetApp.openById(mapping[propertyId]);
    var prefix="NKH_DB_"+String(snapshot.revision);
    var roomFields=["id","room_name","room_type","room_status","sort_order"];
    var bookingFields=["id","booking_group_key","booking_reference","guest_name","room_name","room_type","booking_source","booking_status","check_in","check_out","phone","email","adults","children","children_ages","meal_plan","total_amount","received_amount","currency_code","payment_status","voucher_sent","notes"];
    function writeVerified(name,fields,rows){
      var sheet=ss.getSheetByName(name);
      if(sheet && sheet.getRange("A1").getNote()!=="NKH_DATABASE_MIRROR:"+propertyId)throw new Error("Existing tab not owned by worker");
      if(!sheet){sheet=ss.insertSheet(name);sheet.getRange("A1").setNote("NKH_DATABASE_MIRROR:"+propertyId);}
      var values=[fields].concat(rows.map(function(row){
        if(String(row.property_id)!==String(propertyId))throw new Error("Foreign property row");
        return fields.map(function(field){var v=row[field];return v==null?"":typeof v==="object"?JSON.stringify(v):String(v);});
      }));
      if(sheet.getMaxRows()<values.length)sheet.insertRowsAfter(sheet.getMaxRows(),values.length-sheet.getMaxRows());
      if(sheet.getMaxColumns()<fields.length)sheet.insertColumnsAfter(sheet.getMaxColumns(),fields.length-sheet.getMaxColumns());
      sheet.getDataRange().clearContent();
      var range=sheet.getRange(1,1,values.length,fields.length);
      range.setNumberFormat("@");
      // Leading apostrophe prevents formula interpretation, including guest-supplied text.
      range.setValues(values.map(function(row){return row.map(function(v){return v===""?"":"'"+v;});}));
      SpreadsheetApp.flush();
      if(JSON.stringify(range.getDisplayValues())!==JSON.stringify(values))throw new Error("Mirror readback mismatch");
      if(range.getFormulas().some(function(row){return row.some(Boolean);}))throw new Error("Unexpected formula");
    }
    writeVerified(prefix+"_Rooms",roomFields,snapshot.rooms);
    writeVerified(prefix+"_Bookings",bookingFields,snapshot.bookings);
    // No acknowledgement: these are review mirrors, not the existing calendar layout.
    return {success:true,revision:String(snapshot.revision),rooms:snapshot.rooms.length,bookings:snapshot.bookings.length,acknowledged:false};
  }finally{lock.releaseLock();}
}
