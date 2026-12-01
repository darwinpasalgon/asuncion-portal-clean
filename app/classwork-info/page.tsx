import Link from "next/link";

export const metadata={title:"ANHS Portal Classwork"};
export default function ClassworkInfo(){
 return <main style={{maxWidth:780,margin:"60px auto",padding:24,fontFamily:"system-ui",fontSize:16,lineHeight:1.8,color:"#234632"}}>
  <p style={{fontSize:14,fontWeight:750}}>ASUNCION NATIONAL HIGH SCHOOL</p><h1 style={{fontSize:38,lineHeight:1.25}}>ANHS Portal Classwork</h1>
  <p>A place for teachers and students to share learning activities, turn in work and keep useful feedback together.</p>
  <ul><li>Assignments, quizzes, class questions and learning materials for assigned subjects and sections.</li><li>Deadlines, drafts, submissions, returned scores and private teacher comments.</li><li>Optional Google Drive attachments that stay in each student's own Drive.</li></ul>
  <h2>How Google Drive is used</h2><p>After signing in to ANHS Portal, a student can select files through Google. The portal grants the assigned teacher Viewer access and verifies sharing when the work is turned in. The portal keeps the file link and learning record, while the student keeps the file in Drive.</p>
  <p>Students sign in with their LRN. Personnel use their school-issued accounts. Connecting Google Drive does not replace the school login.</p>
  <p><Link href="/portal/classwork" style={{display:"inline-block",background:"#285a3d",color:"white",padding:"12px 20px",borderRadius:12,textDecoration:"none"}}>Open ANHS Classwork</Link></p>
  <p><Link href="/classwork-privacy">Read the Classwork and Google Drive privacy policy</Link></p>
 </main>;
}
