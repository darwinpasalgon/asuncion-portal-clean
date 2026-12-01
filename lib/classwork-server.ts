import { NextRequest } from "next/server";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabase-config";
import { LearningError } from "@/lib/learning-server";

export function classworkOrigin(request:NextRequest) {
 const origin=request.headers.get("origin");
 if(!origin || origin!==new URL(request.url).origin)throw new LearningError("Open this form in ANHS Portal and try again.",403);
}
export async function classworkRpc(action:string,data:unknown,token?:string) {
 return rpc("classwork_workspace",{p_action:action,p_data:data},token);
}
export async function googleBackend(action:string,data:unknown) {
 const key=process.env.CLASSWORK_SERVER_KEY;
 if(!key)throw new LearningError("The Google Drive connection is awaiting administrator setup.",503);
 return rpc("classwork_google_backend",{p_key:key,p_action:action,p_data:data});
}
async function rpc(name:string,data:unknown,token?:string) {
 const r=await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`,{method:"POST",cache:"no-store",
  headers:{apikey:SUPABASE_PUBLISHABLE_KEY,...(token?{Authorization:`Bearer ${token}`}:{ }),"Content-Type":"application/json"},body:JSON.stringify(data),signal:AbortSignal.timeout(20000)});
 const d=await r.json().catch(()=>null);
 if(!r.ok)throw new LearningError(["P0001","42501","40001"].includes(d?.code)?d.message:"Unable to save or load Classwork. Check your form and try again.",d?.code==="42501"?403:d?.code==="40001"?409:r.status>=500?503:400);
 return d;
}
