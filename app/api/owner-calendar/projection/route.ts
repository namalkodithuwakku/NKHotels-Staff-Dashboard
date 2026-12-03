import {createHash,timingSafeEqual} from "node:crypto";
import {NextRequest,NextResponse} from "next/server";
import {supabaseAdmin} from "../../../lib/supabaseAdmin";
type Row=Record<string,unknown>;
export async function POST(req:NextRequest){
 if(process.env.NKH_PROJECTION_WORKER_ENABLED!=="true")return NextResponse.json({success:false},{status:503});
 const key=process.env.NKH_PROJECTION_WORKER_KEY;
 const hash=(s:string)=>createHash("sha256").update(s).digest();
 if(!key||!timingSafeEqual(hash(req.headers.get("authorization")||""),hash("Bearer "+key)))return NextResponse.json({success:false},{status:401});
 try{
 const body=await req.json(),id=String(body.propertyId||"");
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))return NextResponse.json({success:false},{status:400});
 if(body.action==="snapshot"){
 const snapshot=await supabaseAdmin<Row|null>("rpc/nkh_projection_snapshot",{method:"POST",body:{p_property_id:id}});
 return NextResponse.json({success:true,snapshot},{headers:{"Cache-Control":"no-store"}});
 }
 if(body.action==="ack"&&/^[1-9][0-9]{0,18}$/.test(String(body.revision))){
 const acknowledged=await supabaseAdmin<boolean>("rpc/nkh_projection_ack",{method:"POST",body:{p_property_id:id,p_revision:String(body.revision)}});
 return NextResponse.json({success:true,acknowledged});
 }
 return NextResponse.json({success:false},{status:400});
 }catch{return NextResponse.json({success:false,message:"Projection service unavailable"},{status:503});}
}
