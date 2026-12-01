import Link from "next/link";

export const metadata={title:"Classwork & Google Drive privacy | ANHS Portal"};
export default function ClassworkPrivacy(){
 return <main style={{maxWidth:780,margin:"50px auto",padding:"24px",fontFamily:"system-ui",color:"#234632",lineHeight:1.8,fontSize:16}}>
  <p style={{fontWeight:750,fontSize:14}}>ASUNCION NATIONAL HIGH SCHOOL · ANHS PORTAL</p>
  <h1 style={{fontSize:34,lineHeight:1.3}}>Classwork and Google Drive privacy</h1>
  <p>Classwork helps enrolled students receive activities, turn in work and communicate privately with their assigned teachers. Connecting Google Drive is optional; students can also submit written responses when an activity allows them.</p>
  <h2>Google account access</h2><p>Students keep their existing ANHS Portal login. When a student chooses to attach a Drive file, Google asks them to authorize access to selected files using the Drive file scope. The portal reads the connected Google account email, the selected file’s name, type, ownership and sharing permissions. It does not request access to every file in the student’s Drive.</p>
  <p>Teachers can optionally authorize Google Picker with the Drive file scope to add a learning resource. The browser uses a short-lived access token for Picker. Classwork saves the selected file’s name and link with the post. Teachers manage student access in Google Drive.</p>
  <h2>Files and teacher access</h2><p>Photos, documents and videos stay in the student’s Google Drive. The portal grants the assigned teacher and active co-teachers Viewer access to selected attachments and checks access again at turn in. It does not make files public or transfer ownership. Existing sharing permissions can still allow other people to open a file.</p>
  <p>Students remain the owners and can later edit, remove or restrict their files. The portal does not preserve a frozen copy of the file’s contents.</p>
  <h2>Records stored by the portal</h2><p>The portal stores the file link and metadata, written responses, submission status, scores, teacher feedback and private comments. Classwork records are available to the learner, the assigned class teachers and the school super administrator as needed for teaching and school administration.</p>
  <p>Student Google authorization tokens are encrypted and kept in private server records. Teachers’ Picker access tokens stay in the browser for the selection and are never sent to the portal server. Google data is used to provide the requested classwork and sharing features.</p>
  <h2>Disconnecting and record requests</h2><p>A student can use “Disconnect Google Drive” inside an activity to delete the portal’s saved Google credentials. The portal also attempts to revoke the authorization at Google. Existing shared links, school submissions and teacher feedback remain as learning records; disconnecting does not remove a teacher’s existing Drive permission.</p>
  <p>Students can review or revoke access in their Google account’s connected-app settings. For assistance, corrections, access removal or deletion requests concerning school records, contact your subject teacher or the ANHS Portal super administrator through the school.</p>
  <p><Link href="/">Visit ANHS Portal</Link> · <Link href="/portal/classwork">Open Classwork</Link></p>
 </main>;
}
