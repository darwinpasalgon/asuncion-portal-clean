import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

function key(){
 const raw=process.env.GOOGLE_DRIVE_TOKEN_KEY??"",bytes=Buffer.from(raw,"base64");
 if(bytes.length!==32)throw new Error("The Google token encryption key is not configured.");
 return bytes;
}
export function seal(value:unknown,purpose:string):string {
 const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key(),iv);
 cipher.setAAD(Buffer.from(purpose));
 const encrypted=Buffer.concat([cipher.update(JSON.stringify(value),"utf8"),cipher.final()]);
 return ["v1",iv.toString("base64url"),cipher.getAuthTag().toString("base64url"),encrypted.toString("base64url")].join(".");
}
export function unseal<T>(value:string,purpose:string):T {
 const [version,iv,tag,payload,...rest]=value.split(".");
 if(version!=="v1"||!iv||!tag||!payload||rest.length)throw new Error("The saved Google connection is invalid. Connect again.");
 const decipher=createDecipheriv("aes-256-gcm",key(),Buffer.from(iv,"base64url"));
 decipher.setAAD(Buffer.from(purpose));decipher.setAuthTag(Buffer.from(tag,"base64url"));
 return JSON.parse(Buffer.concat([decipher.update(Buffer.from(payload,"base64url")),decipher.final()]).toString("utf8")) as T;
}
export const nonce=()=>randomBytes(32).toString("base64url");
export const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
export const challenge=(s:string)=>createHash("sha256").update(s).digest("base64url");
