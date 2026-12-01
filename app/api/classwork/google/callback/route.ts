import { NextRequest, NextResponse } from "next/server";
import { finishPicker } from "@/lib/classwork-google";

export async function GET(request:NextRequest){
 let success=true;
 try{await finishPicker(request.nextUrl.searchParams);}catch{success=false;}
 // A clean redirect removes the authorization code from the rendered page and referrer.
 const origin=process.env.ANHS_PUBLIC_ORIGIN??"https://asuncion-nhs.vercel.app";
 return NextResponse.redirect(new URL(`/classwork-google-complete?result=${success?"success":"failed"}`,origin),{status:303,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
}
