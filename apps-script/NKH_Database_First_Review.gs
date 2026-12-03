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
