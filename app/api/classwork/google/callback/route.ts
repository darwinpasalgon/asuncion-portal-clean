import { NextRequest, NextResponse } from "next/server";
import { finishPicker } from "@/lib/classwork-google";
import { LearningError, learningIdentity } from "@/lib/learning-server";

export async function GET(request:NextRequest){
 let result="success";
 try{
  const {profile}=await learningIdentity(request);
  if(profile.role!=="student")throw new LearningError("Use the learner account that started this request.",403);
  await finishPicker(request.nextUrl.searchParams,profile.id);
 }catch(e){result=e instanceof LearningError&&e.status===401?"sign_in":"failed";}
 // A clean redirect removes the authorization code from the rendered page and referrer.
 const origin=process.env.ANHS_PUBLIC_ORIGIN??"https://asuncion-nhs.vercel.app";
 return NextResponse.redirect(new URL(`/classwork-google-complete?result=${result}`,origin),{status:303,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
}
