"use client";

import { useEffect, useState } from "react";
import { Archive, BookOpen, CheckCircle2, Copy, FileDown, Lightbulb, Plus, Printer, Save } from "lucide-react";
import { usePortal } from "@/components/portal/portal-shell";
import { filipinoSubject, lessonHeader, lessonSections, lessonValue } from "@/lib/ilaw-format";
import { validateIlaw, type IlawContent, type IlawSession } from "@/lib/learning-workspaces";
import styles from "@/components/learning/workspaces.module.css";

type SavedPlan = { id: string; title: string; subject: string; grade_level: number; term_no: number; week_no: number; status: string; owner_id: string; updated_at: string; owner?: { full_name: string }; content?: IlawContent };
const emptySession = (): IlawSession => ({ intentions: "", learning_experiences: "", assessment: "", ways_forward: "" });
const emptyPlan = (): IlawContent => ({ title: "", subject: "", grade_level: 7, section: "", term_no: 1, week_no: 1, lesson_date: "", duration_minutes: 60, language: "English", competencies: "", learner_context: "", references: "", materials: "", sessions: [emptySession()] });
async function api(url: string, init?: RequestInit) {
  let r = await fetch(url, { cache: "no-store", ...init });
  if (r.status === 401 && url !== "/api/auth/me") {
    const refresh = await fetch("/api/auth/me", { cache: "no-store" });
    if (refresh.ok) r = await fetch(url, { cache: "no-store", ...init });
  }
  const x = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(x.error ?? "Unable to reach lesson planning.");
  return x;
}
export default function IlawPage() {
  const { session } = usePortal();
  const allowed = ["teacher", "administrator"].includes(session.profile.role);
  const [content, setContent] = useState<IlawContent>(emptyPlan);
  const [saved, setSaved] = useState<SavedPlan | null>(null);
  const [plans, setPlans] = useState<SavedPlan[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [activeSession, setActiveSession] = useState(0);
  const [reviewed, setReviewed] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState(false);
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [teacherName, setTeacherName] = useState(session.profile.full_name);

  async function loadPlans(next = 0) {
    const x = await api(`/api/ilaw?page=${next}&archived=${showArchived ? 1 : 0}`);
    setPlans(old => next ? [...old, ...x.plans] : x.plans); setPage(next); setHasMore(x.hasMore);
  }
  useEffect(() => { if (allowed) void loadPlans().catch(e => setError(e.message)); }, [allowed, showArchived]);
  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ""; } };
    const navigation = (event: Event) => { if (dirty && !window.confirm("Leave this lesson plan without saving your changes?")) event.preventDefault(); };
    window.addEventListener("beforeunload", handler);
    window.addEventListener("anhs-before-navigate", navigation);
    return () => { window.removeEventListener("beforeunload", handler); window.removeEventListener("anhs-before-navigate", navigation); };
  }, [dirty]);
  function change<K extends keyof IlawContent>(key: K, value: IlawContent[K]) {
    setContent(c => ({ ...c, [key]: value })); setDirty(true); setReviewed(false); setSuccess("");
  }
  function changeSession(key: keyof IlawSession, value: string) {
    change("sessions", content.sessions.map((s, i) => i === activeSession ? { ...s, [key]: value } : s));
  }
  function sessionCount(count: number) {
    if (count < content.sessions.length && !window.confirm("Remove the last session(s) and their unsaved content?")) return;
    change("sessions", Array.from({ length: count }, (_, i) => content.sessions[i] ?? emptySession()));
    setActiveSession(i => Math.min(i, count - 1));
  }
  function newPlan() {
    if (dirty && !window.confirm("Start a new plan without saving the current changes?")) return;
    setContent(emptyPlan()); setSaved(null); setReviewed(false); setDirty(false); setPreview(false); setActiveSession(0); setError(""); setSuccess(""); setTeacherName(session.profile.full_name);
  }
  async function openPlan(id: string) {
    if (dirty && !window.confirm("Open another plan without saving the current changes?")) return;
    setWorking("open"); setError(""); setSuccess("");
    try {
      const { plan } = await api(`/api/ilaw?id=${id}`);
      setContent(validateIlaw(plan.content)); setSaved(plan); setReviewed(plan.teacher_reviewed); setDirty(false); setPreview(true); setActiveSession(0); setTeacherName(plan.owner?.full_name ?? session.profile.full_name);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to open the plan."); }
    finally { setWorking(""); }
  }
  async function save(status: "draft" | "ready" | "archived") {
    setError(""); setSuccess(""); setWorking("save");
    try {
      const validated = validateIlaw(content, status === "ready");
      if (status === "ready" && !reviewed) throw new Error("Confirm your review before marking this plan ready.");
      const x = await api("/api/ilaw", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: saved?.id, expected_updated_at: saved?.updated_at, content: validated, status, teacher_reviewed: reviewed }) });
      setSaved(x.plan); setContent(validated); setDirty(false); setPreview(true); setReviewed(x.plan.teacher_reviewed);
      setSuccess(status === "archived" ? "Plan archived. Its record is retained." : status === "ready" ? "Your reviewed ILAW plan is saved and ready to export." : "Draft saved. You can continue editing it later.");
      await loadPlans();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to save the plan."); }
    finally { setWorking(""); }
  }
  async function downloadWord() {
    if (!saved || dirty) return;
    setWorking("export"); setError("");
    try { await api("/api/auth/me"); window.location.assign(`/api/ilaw/export?id=${saved.id}`); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to export the plan."); }
    finally { setWorking(""); }
  }
  function generate(print = false) {
    setError("");
    try { validateIlaw(content); setPreview(true); if (print) requestAnimationFrame(() => window.print()); }
    catch (e) { setError(e instanceof Error ? e.message : "Complete the lesson details first."); }
  }
  if (!allowed) return <main className={styles.page}><div className={styles.empty}><BookOpen size={32}/><strong>Lesson planning is for teaching personnel.</strong><p>Your learning materials and assigned support are available through Learning Resources and ARAL Support.</p><a className={styles.secondary} href="/portal/aral">Open ARAL Support</a></div></main>;
  const current = content.sessions[activeSession] ?? content.sessions[0];
  const header = lessonHeader(content, teacherName);
  const t = (en: string, tl: string) => header.fil ? tl : en;
  const sections = lessonSections(header.fil);
  return <main className={styles.page} lang={header.fil ? "fil" : "en"}>
    <header className={`${styles.hero} ${styles.noPrint}`}><div><span className={styles.eyebrow}>ILAW</span><h1>{t("ILAW lesson plan","Banghay-aralin sa ILAW")}</h1><p>{t("Prepare, review, and export your daily lesson plan.","Bumuo, magsuri, at mag-export ng pang-araw-araw na banghay-aralin.")}</p></div><div className={styles.heroIcon}><Lightbulb/></div></header>
    {error && <div className={styles.error} role="alert">{error}</div>}{success && <div className={styles.success} role="status">{success}</div>}
    <div className={styles.workspace}>
      <aside className={styles.aside}><h2>{t("Lesson plan library","Mga nakaimbak na banghay")}</h2><button className={`${styles.button} ${styles.full}`} onClick={newPlan} disabled={!!working}><Plus size={16}/>{t("New lesson plan","Bagong banghay-aralin")}</button><p>{t("Your drafts and reviewed plans.","Mga burador at sinuring banghay-aralin.")}</p><label className={styles.archiveToggle}><input type="checkbox" checked={showArchived} disabled={!!working} onChange={e => setShowArchived(e.target.checked)}/>{t("Show archived plans","Ipakita ang mga nakaarkibong banghay")}</label><div className={styles.savedList}>{plans.map(p => <button key={p.id} className={`${styles.savedItem} ${saved?.id === p.id ? styles.selected : ""}`} onClick={() => void openPlan(p.id)} disabled={!!working}><strong>{p.title}</strong><small>{p.subject} · Grade {p.grade_level}<br/>Term {p.term_no} · Week {p.week_no} · {p.status === "ready" ? "Reviewed" : "Draft"}</small>{session.profile.role === "administrator" && <small>{p.owner?.full_name}</small>}</button>)}{!plans.length && <div className={styles.empty}><BookOpen size={24}/><p>{t("Your saved plans will appear here.","Dito lilitaw ang iyong mga naimbak na banghay.")}</p></div>}</div>{hasMore && <button className={`${styles.quiet} ${styles.full}`} onClick={() => void loadPlans(page + 1).catch(e => setError(e.message))}>{t("Load older plans","Ipakita ang mga naunang banghay")}</button>}</aside>
      <fieldset className={`${styles.main} ${styles.fieldset}`} disabled={!!working} aria-label="ILAW lesson plan editor">
        <div className={`${styles.toolbar} ${styles.noPrint}`}><span className={`${styles.badge} ${dirty ? styles.mutedBadge : ""}`}>{dirty ? t("Unsaved changes","May pagbabagong hindi pa nai-save") : saved ? saved.status === "ready" ? t("Teacher-reviewed","Sinuri ng guro") : saved.status === "archived" ? t("Archived","Nakaarkibo") : t("Draft saved","Naka-save ang burador") : t("New plan","Bagong banghay")}</span><div className={styles.row}><button className={styles.secondary} onClick={() => generate()}><BookOpen size={15}/>{t("Generate preview","Ipakita ang banghay")}</button><button className={styles.secondary} onClick={() => generate(true)}><Printer size={15}/>{t("Print / Save PDF","I-print / I-save bilang PDF")}</button><button className={styles.secondary} disabled={!saved || dirty || !!working} onClick={() => void downloadWord()} title={dirty || !saved ? "Save the current plan before downloading Word." : "Download the saved plan as an editable Word document."}><FileDown size={15}/>Word</button></div></div>
        <section className={`${styles.card} ${styles.editor}`}><div className={styles.cardHead}><div><h2>{t("Lesson details","Mga detalye ng aralin")}</h2><p>{t("Use your actual BOW, curriculum references, and classroom context.","Gamitin ang BOW, gabay pangkurikulum, at konteksto ng iyong klase.")}</p></div><span className={styles.badge}>{t("Teacher-led","Pinamumunuan ng guro")}</span></div><div className={styles.formGrid}>
          <label className={`${styles.field} ${styles.wide}`}>{t("Lesson title","Pamagat ng aralin")}<input value={content.title} maxLength={180} onChange={e => change("title", e.target.value)} placeholder={t("e.g. Assembling a computer","Hal. Pagsusuri ng isang sanaysay")}/></label>
          <label className={styles.field}>{t("Learning area","Asignatura")}<input value={content.subject} maxLength={120} onChange={e => change("subject", e.target.value)} placeholder={t("e.g. Filipino, Araling Panlipunan, Values Education","Hal. Filipino, Araling Panlipunan, Values Education")}/></label>
          <label className={styles.field}>{t("Grade level","Baitang")}<select value={content.grade_level} onChange={e => change("grade_level", Number(e.target.value))}>{[7,8,9,10,11,12].map(g => <option key={g} value={g}>{t("Grade","Baitang")} {g}</option>)}</select></label>
          <label className={styles.field}>{t("Section / group","Seksiyon / pangkat")}<input value={content.section} maxLength={120} onChange={e => change("section", e.target.value)} placeholder={t("Section or learner group","Seksiyon o pangkat ng mga mag-aaral")}/></label>
          <label className={styles.field}>{t("Lesson date","Petsa ng pagtuturo")}<input type="date" value={content.lesson_date} onChange={e => change("lesson_date", e.target.value)}/></label>
          <label className={styles.field}>{t("Term","Termino")}<select value={content.term_no} onChange={e => change("term_no", Number(e.target.value))}>{[1,2,3].map(t => <option value={t} key={t}>{header.fil ? "Termino" : "Term"} {t}</option>)}</select></label>
          <label className={styles.field}>{t("Week","Linggo")}<input type="number" min={1} max={53} value={content.week_no} onChange={e => change("week_no", Number(e.target.value))}/></label>
          <label className={styles.field}>{t("Number of sessions","Bilang ng sesyon")}<select value={content.sessions.length} onChange={e => sessionCount(Number(e.target.value))}>{[1,2,3,4,5].map(n => <option value={n} key={n}>{n} {t(n > 1 ? "sessions" : "session","sesyon")}</option>)}</select></label>
          <label className={styles.field}>{t("Minutes per session","Minuto bawat sesyon")}<input type="number" min={10} max={240} value={content.duration_minutes} onChange={e => change("duration_minutes", Number(e.target.value))}/></label>
          <label className={`${styles.field} ${styles.wide}`}>{t("Language of instruction","Wikang panturo")}<input readOnly={filipinoSubject(content.subject)} value={filipinoSubject(content.subject) ? "Filipino" : content.language} maxLength={80} onChange={e => change("language", e.target.value)} placeholder="English, Filipino, or your classroom language"/></label>
        </div></section>
        <section className={`${styles.card} ${styles.editor}`}><div className={styles.cardHead}><div><h2>{t("Shape the learning experience","Mga bahagi ng banghay-aralin")}</h2><p>{t("Plan the intentions, learning experiences, assessment, and next steps for each session.","Ihanda ang mga layunin, karanasan sa pagkatuto, pagtataya, at susunod na hakbang sa bawat sesyon.")}</p></div></div><div className={styles.sessionTabs}>{content.sessions.map((_, i) => <button type="button" key={i} className={`${styles.tab} ${activeSession === i ? styles.activeTab : ""}`} onClick={() => setActiveSession(i)}>{t("Session","Sesyon")} {i + 1}</button>)}{activeSession > 0 && <button type="button" className={styles.quiet} onClick={() => { if (window.confirm("Replace this session’s content with a copy of the previous session?")) change("sessions", content.sessions.map((s,i) => i === activeSession ? { ...content.sessions[i - 1] } : s)); }}><Copy size={14}/>{t("Copy previous","Kopyahin ang naunang sesyon")}</button>}</div>
          {sections.map(section => <section key={section.title} className={styles.sectionField}>
            <h3>{section.title}</h3>
            {section.fields.map(field => <label className={styles.field} key={field.key}>
              {field.label}{field.scope === "plan" && content.sessions.length > 1 && <small>{t("All sessions","Para sa lahat ng sesyon")}</small>}
              <textarea rows={field.key === "learning_experiences" ? 6 : 3} placeholder={field.hint}
                value={lessonValue(content, current, field)}
                maxLength={field.key === "learning_experiences" ? 20000 : field.key === "ways_forward" ? 10000 : field.key === "materials" ? 5000 : ["references","learner_context"].includes(field.key) ? 8000 : 12000}
                onChange={e => field.scope === "plan" ? change(field.key as keyof IlawContent, e.target.value) : changeSession(field.key as keyof IlawSession, e.target.value)} />
            </label>)}
          </section>)}
          <div className={styles.divider}/><label className={styles.check}><input type="checkbox" checked={reviewed} onChange={e => setReviewed(e.target.checked)}/><span>{t("I have reviewed the competencies, lesson content, activities, and assessment for my learners. Reflections will be completed using actual classroom observations.","Nasuri ko ang mga kasanayan, nilalaman, gawain, at pagtataya. Ibabatay ko ang pagninilay sa aktuwal na nangyari sa klase.")}</span></label><div className={styles.formActions}>{saved && <button className={styles.quiet} onClick={() => void save("archived")} disabled={!!working}><Archive size={15}/>{t("Archive","I-archive")}</button>}<button className={styles.secondary} onClick={() => void save("draft")} disabled={!!working}><Save size={15}/>{working === "save" ? t("Saving…","Sine-save…") : t("Save draft","I-save ang burador")}</button><button className={styles.button} onClick={() => void save("ready")} disabled={!!working || !reviewed}><CheckCircle2 size={16}/>{t("Save reviewed plan","I-save ang sinuring banghay")}</button></div>
        </section>
        <article className={`${styles.paper} ${preview ? "" : styles.hiddenPreview}`} id="ilaw-preview">
          <div className={styles.paperHeader}>
            <img src="/ilaw/deped.png" alt="DepEd"/>
            <div><small>{header.agency}<br/>{header.division}</small>
            <strong>ASUNCION NATIONAL HIGH SCHOOL</strong><small>{header.name}</small></div>
            <img src="/ilaw/anhs.png" alt="Asuncion National High School"/>
          </div>
          <h2>{content.title}</h2><span className={styles.badge}>{saved?.status === "ready" && !dirty ? t("Teacher-reviewed","Sinuri ng guro") : t("Draft","Burador")}</span>
          <table className={styles.planTable}><tbody>{header.rows.map(([label,value]) => <tr key={label}><th scope="row">{label}</th><td>{value}</td></tr>)}</tbody></table>
          {content.sessions.map((session,i) => <section key={i} className={styles.paperSession}>
            <h2>{t("Session","Sesyon")} {i+1}</h2>
            {sections.map(section => <section key={section.title}><h3>{section.title}</h3>
              <table className={styles.planTable}><tbody>{section.fields.map(field => <tr key={field.key}><th scope="row">{field.label}</th><td>{lessonValue(content,session,field) || "—"}</td></tr>)}</tbody></table>
            </section>)}
          </section>)}
          <p>{t("Prepared by","Inihanda ni")} · {teacherName}</p>
        </article>
      </fieldset>
    </div>
  </main>;
}
