import Link from "next/link";

export default async function GoogleComplete({searchParams}:{searchParams:Promise<{result?:string}>}){
 const result=(await searchParams).result,done=result==="success";
 return <main style={{maxWidth:560,margin:"12vh auto",padding:28,fontFamily:"system-ui",lineHeight:1.7,color:"#234d39"}}>
  <p style={{fontSize:14,fontWeight:700}}>ANHS PORTAL · CLASSWORK</p>
  <h1 style={{fontSize:30}}>{done?"Your Drive files are attached.":result==="sign_in"?"Sign in to ANHS Portal in this browser.":"Google Drive could not finish connecting."}</h1>
  <p>{done?"Viewer access has been granted to your assigned teacher. Return to ANHS Portal to review the attachments and turn in your work.":result==="sign_in"?"Use the same learner account that started the attachment. Then open your activity, cancel the pending Google selection and attach the files again. This keeps each Google connection with the correct learner.":"Return to your activity in ANHS Portal to see the connection status and try again. Your saved response is still available."}</p>
  <p>If you started in the Android app, switch back to the app.</p>
  <Link href="/portal/classwork" style={{display:"inline-block",padding:"12px 20px",background:"#24543a",color:"white",borderRadius:12,textDecoration:"none"}}>Open Classwork</Link>
 </main>;
}
