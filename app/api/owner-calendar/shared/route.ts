import { createHash, timingSafeEqual, randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "../../../lib/supabaseAdmin";
import { verifyLegacyOwnerSession } from "../../../lib/legacyOwnerSession";

type Row = Record<string, unknown>;
const str = (v: unknown) => String(v ?? "");
function fail(message: string, status: number) { return NextResponse.json({ success: false, message }, { status }); }
function authorized(request: NextRequest) {
  const key = process.env.NKH_SHARED_CALENDAR_API_KEY;
  const supplied = request.headers.get("authorization") || "";
  if (!key) return false;
  return timingSafeEqual(createHash("sha256").update(supplied).digest(), createHash("sha256").update("Bearer " + key).digest());
}
function reservation(b: Row, group: Row[]) {
  const id = str(b.booking_group_key || b.id);
  const rooms = group.flatMap(x => {
    const dates: {room: string; roomType: string; date: string}[] = [];
    const d = new Date(str(x.check_in) + "T00:00:00Z");
    for (let i=0; i<3660 && d.toISOString().slice(0,10)<str(x.check_out); i++,d.setUTCDate(d.getUTCDate()+1)) dates.push({room:str(x.room_name),roomType:str(x.room_type),date:d.toISOString().slice(0,10)});
    return dates;
  });
  const details = { bookingId:id, guest:str(b.guest_name), room:str(b.room_name), roomType:str(b.room_type), source:str(b.booking_source), bookingStatus:str(b.booking_status), checkIn:str(b.check_in), checkOut:str(b.check_out), bookingRef:str(b.booking_reference), phone:str(b.phone), email:str(b.email), adults:b.adults, children:b.children, childrenAges:b.children_ages, mealPlan:str(b.meal_plan), currency:str(b.currency_code), totalAmount:b.total_amount, receivedAmount:b.received_amount, balance:Number(b.total_amount||0)-Number(b.received_amount||0), paymentStatus:str(b.payment_status), voucherSent:b.voucher_sent, notes:str(b.notes), createdBy:str(b.created_by), createdTime:str(b.created_at), updatedTime:str(b.updated_at), rooms };
  return {...details,id,status:details.bookingStatus,details};
}
export async function POST(request: NextRequest) {
  if (process.env.NKH_OWNER_CALENDAR_READ_ENABLED !== "true") return fail("Calendar service disabled",503);
  if (!authorized(request)) return fail("Unauthorized",401);
  try {
    const input = await request.json();
    if (!["data","updateRoomStatus","cancelBooking","moveBookingRoom","saveBooking"].includes(input.action)) return fail("Calendar operation not enabled",503);
    const clientId = str(input.clientId).trim();
    const token = str(input.sessionToken);
    const year = Number(input.year), month = Number(input.month);
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(clientId) || !token || token.length>256 || (input.action === "data" && (!Number.isInteger(year) || year<2000 || year>2100 || !Number.isInteger(month) || month<1 || month>12))) return fail("Invalid calendar request",400);
    const properties = await supabaseAdmin<Row[]>(`nkh_properties?client_code=eq.${encodeURIComponent(clientId)}&select=id,client_code,property_name&limit=2`);
    if (properties.length!==1) return fail("Hotel access denied",403);
    const p=properties[0], pid=str(p.id);
    if (process.env.NKH_OWNER_LEGACY_SESSION_VERIFY !== "true") return fail("Legacy session verification not configured",503);
    const legacy = await verifyLegacyOwnerSession(token,clientId);
    if (!legacy) return fail("Session expired or hotel access denied",403);
    const tokenHash=createHash("sha256").update(token).digest("hex");
    if(process.env.NKH_OWNER_SESSION_PROVISION_ENABLED==="true"){
      await supabaseAdmin("rpc/nkh_provision_owner_session",{method:"POST",body:{p_token_hash:tokenHash,p_username:legacy.username,p_role:legacy.role,p_property_id:pid}});
    }
    const actors=await supabaseAdmin<Row[]>("rpc/nkh_authorize_owner_calendar",{method:"POST",body:{p_token_hash:tokenHash,p_property_id:pid}});
    if(actors.length!==1||legacy.username.toUpperCase()!==str(actors[0].username).toUpperCase()||legacy.role!==str(actors[0].role))return fail("Session expired or hotel access denied",403);
    if (input.action !== "data") {
      if (process.env.NKH_OWNER_CALENDAR_WRITE_ENABLED !== "true") return fail("Calendar writes disabled",503);
      const actor=actors[0], role=str(actor.role), username=str(actor.username);
      if (!["CLIENT","TEAM","MASTER"].includes(role)) return fail("Access denied",403);
      if (input.action !== "updateRoomStatus" && !["TEAM","MASTER"].includes(role)) return fail("Access denied",403);
      const call=(action:string,bookingId:string|null,room:string|null,status:string|null,reason:string|null)=>supabaseAdmin<Row>("rpc/nkh_native_calendar_operation",{method:"POST",body:{p_property_id:pid,p_action:action,p_booking_id:bookingId,p_room:room,p_status:status,p_actor:username,p_reason:reason}});
      if(input.action==="updateRoomStatus"){
        const room=str(input.roomName).trim(),status=str(input.status).toUpperCase().replace(/[ -]+/g,"_");
        if(!room||!["READY","OCCUPIED","DIRTY","CLEANING","NOT_AVAILABLE"].includes(status))return fail("Invalid room status",400);
        const result=await call("room_status",null,room,status,null);
        return NextResponse.json({...result,message:"Room status updated successfully",roomType:str(input.roomType)});
      }
      if(input.action==="saveBooking"){
        const edit=str(input.mode).toLowerCase()==="edit";
        if(!edit&&!["","add"].includes(str(input.mode).toLowerCase()))return fail("Invalid booking mode",400);
        const key=edit?str(input.bookingId).trim():`native:${randomUUID()}`;
        if(!/^[A-Za-z0-9:_-]{1,160}$/.test(key))return fail("Booking identifier requires migration",409);
        const expected=edit?await supabaseAdmin<Row[]>(`nkh_calendar_bookings?property_id=eq.${pid}&booking_group_key=eq.${encodeURIComponent(key)}&select=*&order=id.asc&limit=1000`):[];
        if(edit&&(!expected.length||expected.length>=1000||expected.some(b=>str(b.booking_status).toLowerCase()==="cancelled")))return fail("Booking changed; refresh first",409);
        const valid=(v:string)=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
        const next=(v:string)=>new Date(Date.parse(v)+86400000).toISOString().slice(0,10);
        const from=str(input.checkIn),to=str(input.checkOut),source=str(input.source)||"FIT",guest=source==="Blocked"?"Blocked":str(input.guest).trim();
        if(!valid(from)||!valid(to)||from>=to||!guest||guest.length>500)return fail("Invalid booking details",400);
        let selections:unknown;
        try{selections=typeof input.selectedRooms==="string"?JSON.parse(input.selectedRooms):input.selectedRooms;}catch{return fail("Invalid room selections",400);}
        if(!Array.isArray(selections)||!selections.length||selections.length>3660)return fail("Invalid room selections",400);
        const byRoom=new Map<string,Set<string>>();
        for(const item of selections){
          const room=str(item?.room).trim(),date=str(item?.date);
          if(!room||!valid(date)||date<from||date>=to)return fail("Invalid room-night allocation",400);
          const dates=byRoom.get(room)||new Set<string>();dates.add(date);byRoom.set(room,dates);
        }
        const amount=(v:unknown)=>str(v).trim()===""?null:Number(v);
        const total=amount(input.totalAmount),received=amount(input.receivedAmount);
        const adults=Number(input.adults||0),children=Number(input.children||0);
        if([total,received].some(v=>v!==null&&(!Number.isFinite(v)||v<0))||![adults,children].every(v=>Number.isInteger(v)&&v>=0&&v<=1000))return fail("Invalid payment or guest counts",400);
        let ages:unknown=input.childrenAges||[];
        if(typeof ages==="string"){try{ages=JSON.parse(ages);}catch{return fail("Invalid children ages",400);}}
        if(!Array.isArray(ages)||!ages.every(v=>Number.isInteger(Number(v))&&Number(v)>=0&&Number(v)<=17))return fail("Invalid children ages",400);
        const rows:Row[]=[];
        for(const [room,set] of byRoom){
          const dates=[...set].sort();
          let start=dates[0],end=next(start);
          const append=()=>{
            const previous=expected.find(b=>b.room_name===room&&b.check_in===start&&b.check_out===end);
            rows.push({id:previous?.id||randomUUID(),source_key:previous?.source_key||`native:${randomUUID()}`,guest_name:guest,room_name:room,booking_source:source,booking_status:source==="Blocked"?"Blocked":"Confirmed",check_in:start,check_out:end,booking_reference:str(input.bookingRef),phone:str(input.phone),email:str(input.email),adults,children,children_ages:(ages as unknown[]).map(Number),meal_plan:str(input.mealPlan),currency_code:str(input.currency)||"USD",total_amount:total,received_amount:received,payment_status:str(input.paymentStatus)||"Pending Details",voucher_sent:["true","yes","sent","1"].includes(str(input.voucherSent).toLowerCase()),notes:str(input.notes),created_by:previous?.created_by||expected[0]?.created_by||username,created_at:previous?.created_at||expected[0]?.created_at||new Date().toISOString()});
          };
          for(const date of dates.slice(1)){if(date===end){end=next(date);}else{append();start=date;end=next(date);}}
          append();
        }
        await supabaseAdmin("rpc/nkh_replace_native_booking_group",{method:"POST",body:{p_property_id:pid,p_group_key:key,p_rows:rows,p_actor:username,p_expected:expected}});
        return NextResponse.json({success:true,message:"Booking saved successfully",bookingId:key,rooms:[...byRoom.keys()],checkIn:from,checkOut:to});
      }
      const key=str(input.bookingId).trim();
      // Restrict filter syntax until a dedicated parameterized resolver is available.
      if(!/^[A-Za-z0-9:_-]{1,160}$/.test(key))return fail("Booking identifier requires migration",409);
      const matches=await supabaseAdmin<Row[]>(`nkh_calendar_bookings?property_id=eq.${pid}&booking_group_key=eq.${encodeURIComponent(key)}&booking_status=neq.Cancelled&select=*&limit=1000`);
      if(!matches.length||matches.length>=1000)return fail("Booking not found or ambiguous",409);
      if(input.action==="cancelBooking"){
        await call("cancel",str(matches[0].id),null,null,"Owner Portal cancellation");
        return NextResponse.json({success:true,message:"Booking cancelled successfully",bookingId:key,cancelledBy:username});
      }
      const original=str(input.originalRoom),target=str(input.targetRoom);
      const candidates=matches.filter(b=>b.room_name===original&&b.check_in===input.checkIn&&b.check_out===input.checkOut&&b.guest_name===input.guest);
      if(candidates.length!==1||!target||target===original)return fail("Booking changed or room allocation ambiguous",409);
      await call("move",str(candidates[0].id),target,null,null);
      return NextResponse.json({success:true,message:"Booking moved successfully",bookingId:key,originalRoom:original,targetRoom:target});
    }
    const from=`${year}-01-01`,to=`${year+1}-01-01`;
    const [rooms,rows]=await Promise.all([
      supabaseAdmin<Row[]>(`nkh_calendar_rooms?property_id=eq.${pid}&select=room_name,room_type,room_status&order=sort_order.asc,room_name.asc`),
      supabaseAdmin<Row[]>(`nkh_calendar_bookings?property_id=eq.${pid}&booking_status=neq.Cancelled&check_in=lt.${to}&check_out=gt.${from}&select=*&order=check_in.asc,id.asc&limit=1001`)
    ]);
    // Fail closed at the default PostgREST cap rather than silently truncate.
    if(rows.length>=1000 || rooms.length>=1000) return fail("Calendar exceeds safe snapshot size",503);
    const groups=new Map<string,Row[]>();
    for(const b of rows){const k=str(b.booking_group_key||b.id);const g=groups.get(k)||[];g.push(b);groups.set(k,g);}
    const all=rows.map(b=>reservation(b,groups.get(str(b.booking_group_key||b.id))||[b]));
    const start=`${year}-${String(month).padStart(2,"0")}-01`,end=new Date(Date.UTC(year,month,1)).toISOString().slice(0,10);
    const reservations=all.filter(b=>b.checkIn<end&&b.checkOut>start);
    const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Colombo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
    const occupied=new Set(reservations.filter(b=>b.checkIn<=today&&b.checkOut>today).map(b=>b.room)).size;
    return NextResponse.json({success:true,client:{clientId:p.client_code,hotelName:p.property_name},settings:{companyName:"N K Hotels",hotline:"+94117537335",appVersion:"1.0"},rooms:rooms.map(r=>({name:r.room_name,nickname:r.room_type,status:r.room_status})),reservations,bookings:all.filter(b=>b.checkOut>=today),dashboard:{arrivals:reservations.filter(b=>b.checkIn===today).length,departures:reservations.filter(b=>b.checkOut===today).length,inHouse:reservations.filter(b=>b.checkIn<today&&b.checkOut>today).length,occupied,available:Math.max(0,rooms.length-occupied),totalRooms:rooms.length}},{headers:{"Cache-Control":"no-store"}});
  } catch { return fail("Calendar service unavailable",503); }
}
