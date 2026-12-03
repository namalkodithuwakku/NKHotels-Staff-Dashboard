// Server-only validation against the configured legacy deployment.
// Local explicit grants remain mandatory; legacy verification cannot provision accounts.
export async function verifyLegacyOwnerSession(token:string,clientId:string):Promise<{username:string;role:string}|null>{
 try{
  const configured=process.env.NKH_OWNER_LEGACY_SESSION_URL;
  if(!configured)return null;
  const url=new URL(configured);
  if(url.protocol!=="https:"||url.hostname!=="script.google.com"||!/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url.pathname)||url.username||url.password||url.search||url.hash)return null;
  url.searchParams.set("action","resumeSession");
  url.searchParams.set("sessionToken",token);
  const first=await fetch(url,{cache:"no-store",redirect:"manual",signal:AbortSignal.timeout(8000)});
  let response=first;
  if([301,302,303,307,308].includes(first.status)){
   const location=first.headers.get("location");
   if(!location)return null;
   const next=new URL(location);
   if(next.protocol!=="https:"||next.hostname!=="script.googleusercontent.com"||next.username||next.password)return null;
   response=await fetch(next,{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(8000)});
  }
  if(!response.ok)return null;
  const data=await response.json();
  if(data.success!==true||!data.user||!Array.isArray(data.hotels))return null;
  const role=String(data.user.role||"").toUpperCase(),username=String(data.user.username||"").trim();
  if(!username||!["CLIENT","TEAM","MASTER"].includes(role))return null;
  const hotel=data.hotels.find((h:Record<string,unknown>)=>String(h.clientId||"").toUpperCase()===clientId.toUpperCase());
  if(!hotel||String(hotel.status||"").toUpperCase()!=="ACTIVE"||!["ACTIVE","WARNING"].includes(String(hotel.portalStatus||"").toUpperCase()))return null;
  return {username,role};
 }catch{return null;}
}
