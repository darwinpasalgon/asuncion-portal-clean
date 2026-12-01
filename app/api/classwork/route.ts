import { NextRequest } from "next/server";
import { LearningError, learningBody, learningFailure, learningIdentity, learningJson } from "@/lib/learning-server";
import { classworkOrigin, classworkRpc } from "@/lib/classwork-server";
import { cwId, cwNumber, cwText, record, validatePost, validateResponse } from "@/lib/classwork";
import { googleReady, verifyAttachments } from "@/lib/classwork-google";

export async function GET(request:NextRequest){
 try{
  const {token}=await learningIdentity(request),id=request.nextUrl.searchParams.get("id");
  if(id)return learningJson(await classworkRpc("detail",{post_id:cwId(id)},token));
  const rawPage=Number(request.nextUrl.searchParams.get("page")??0),classId=request.nextUrl.searchParams.get("class_id");
  if(!Number.isInteger(rawPage)||rawPage<0||rawPage>10000)throw new LearningError("Choose a valid page.");
  const data=await classworkRpc("workspace",{page:rawPage,class_id:classId?cwId(classId):null,archived:request.nextUrl.searchParams.get("archived")==="1"},token);
  const hasMore=data.posts.length>100;
  return learningJson({...data,posts:data.posts.slice(0,100),hasMore,page:rawPage,google_ready:googleReady()});
 }catch(e){return learningFailure(e);}
}
export async function POST(request:NextRequest){
 try{
  classworkOrigin(request);
  const {token,profile}=await learningIdentity(request),v=record(await learningBody(request)),action=String(v.action);
  let data:unknown;
  if(action==="save_post"){
   if(profile.role==="student")throw new LearningError("Only the class teacher can post work.",403);
   data=validatePost(v.post);
  }else if(["submit","save_response"].includes(action)){
   if(profile.role!=="student")throw new LearningError("Use your own learner account to turn in work.",403);
   const response=validateResponse(v);
   if(action==="submit")await verifyAttachments(profile.id,response.post_id,response.attachment_ids);
   data=response;
  }else if(action==="return"){
   if(profile.role==="student")throw new LearningError("Only the class teacher can return work.",403);
   data={post_id:cwId(v.post_id),student_id:cwId(v.student_id),score:cwNumber(v.score),feedback:cwText(v.feedback,"Feedback",8000),expected_updated_at:cwText(v.expected_updated_at,"Saved version",64,true)};
  }else if(action==="comment")data={post_id:cwId(v.post_id),student_id:profile.role==="student"?profile.id:cwId(v.student_id),message:cwText(v.message,"Message",5000,true)};
  else if(["archive","unsubmit"].includes(action))data={post_id:cwId(v.post_id),expected_updated_at:cwText(v.expected_updated_at,"Saved version",64,true)};
  else throw new LearningError("Choose a valid Classwork action.");
  return learningJson(await classworkRpc(action,data,token));
 }catch(e){return learningFailure(e);}
}
