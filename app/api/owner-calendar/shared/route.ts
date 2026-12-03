import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "../../../lib/supabaseAdmin";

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
    if (!["data","updateRoomStatus","cancelBooking","moveBookingRoom"].includes(input.action)) return fail("Calendar operation not enabled",503);
    const clientId = str(input.clientId).trim();
    const token = str(input.sessionToken);
    const year = Number(input.year), month = Number(input.month);
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(clientId) || !token || token.length>256 || (input.action === "data" && (!Number.isInteger(year) || year<2000 || year>2100 || !Number.isInteger(month) || month<1 || month>12))) return fail("Invalid calendar request",400);
    const properties = await supabaseAdmin<Row[]>(`nkh_properties?client_code=eq.${encodeURIComponent(clientId)}&select=id,client_code,property_name&limit=2`);
    if (properties.length!==1) return fail("Hotel access denied",403);
    const p=properties[0], pid=str(p.id);
    const actors=await supabaseAdmin<Row[]>("rpc/nkh_authorize_owner_calendar",{method:"POST",body:{p_token_hash:createHash("sha256").update(token).digest("hex"),p_property_id:pid}});
    if (actors.length!==1) return fail("Session expired or hotel access denied",403);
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
