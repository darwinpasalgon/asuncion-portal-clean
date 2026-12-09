export function filipinoSubject(subject: string) {
  const name = subject.replace(/([a-z])(?=\d)/gi, "$1 ");
  return /\b(?:filipino|aral(?:ing)?[ .-]*(?:panlipunan|pan)|ap|values?\s*(?:education|ed)|edukasyon\s+(?:sa|ng)\s+pagpapakatao|edukasyon\s+sa\s+pagpapahalaga|esp|ve)\b/i.test(name);
}

type LessonField = {
  key: string;
  scope: "plan" | "session";
  label: string;
  hint: string;
};

export function lessonSections(fil: boolean) {
  const t = (en: string, tl: string) => fil ? tl : en;
  const field = (scope: LessonField["scope"], key: string, en: string, tl: string, hint: string, gabay: string): LessonField =>
    ({scope, key, label: t(en, tl), hint: t(hint, gabay)});
  return [
    {title:t("I. Objectives","I. Mga Layunin"),fields:[
      field("plan","content_standard","Content standard","Pamantayang pangnilalaman","Enter the standard from your curriculum guide.","Ilagay ang pamantayan mula sa gabay pangkurikulum."),
      field("plan","performance_standard","Performance standard","Pamantayan sa pagganap","Identify the expected performance.","Ilarawan ang inaasahang pagganap."),
      field("plan","competencies","Learning competencies","Mga kasanayan sa pagkatuto","Include the curriculum code when available.","Isama ang kodigo kung nakasaad sa gabay."),
      field("session","intentions","Learning objectives","Mga layunin ng aralin","What will learners demonstrate by the end of the lesson?","Ano ang maipamamalas ng mga mag-aaral sa pagtatapos ng aralin?")]},
    {title:t("II. Content","II. Nilalaman"),fields:[
      field("session","topic","Topic and key concepts","Paksa at mahahalagang konsepto","Name the topic and explain the ideas to teach.","Tukuyin ang paksa at ipaliwanag ang mahahalagang konsepto.")]},
    {title:t("III. Learning Resources","III. Kagamitang Panturo"),fields:[
      field("plan","references","References","Mga sanggunian","List the curriculum guide, books and pages, or other sources used.","Ilista ang gabay pangkurikulum, aklat at pahina, o iba pang sangguniang ginamit."),
      field("plan","materials","Materials","Iba pang kagamitang panturo","List the materials needed for the activities.","Ilista ang mga kagamitang kailangan sa mga gawain.")]},
    {title:t("IV. Procedures","IV. Pamamaraan"),fields:[
      field("session","opening","Review and lesson purpose","Balik-aral at paghahabi sa layunin","Connect a previous lesson or experience to the new topic.","Iugnay ang dating aralin o karanasan sa bagong paksa."),
      field("session","learning_experiences","Discussion and guided practice","Pagtalakay at pinatnubayang pagsasanay","Describe the examples, teacher questions and learner activities in order.","Isaayos ang mga halimbawa, tanong ng guro, at gawain ng mga mag-aaral."),
      field("plan","learner_context","Learner context and adaptations","Kalagayan ng klase at pag-angkop ng pagtuturo","Identify relevant learning needs and adjustments.","Tukuyin ang pangangailangan ng klase at angkop na paraan ng pagtuturo."),
      field("session","application","Application and generalization","Paglalapat at paglalahat","How will learners apply the skill and explain what they learned?","Paano ilalapat ng mga mag-aaral ang kasanayan at ilalahad ang kanilang natutuhan?"),
      field("session","assessment","Assessment","Pagtataya","Describe the task and criteria for success.","Ilarawan ang gawain at pamantayan sa pagtataya."),
      field("session","ways_forward","Additional activities and remediation","Karagdagang gawain at paglinang","Plan follow-up practice, enrichment, or additional support.","Magplano ng pagsasanay, pagpapayaman, o karagdagang paggabay.")]},
    {title:t("V. Remarks","V. Mga Tala"),fields:[
      field("session","remarks","Implementation notes","Mga tala sa pagsasagawa","Note changes in timing, activities, or delivery.","Itala ang pagbabago sa oras, gawain, o paraan ng pagtuturo.")]},
    {title:t("VI. Reflection","VI. Pagninilay"),fields:[
      field("session","reflection","Teacher reflection","Pagninilay ng guro","After teaching, record evidence of learning, support needed, and changes for next time.","Pagkatapos magturo, itala ang katibayan ng pagkatuto, kinakailangang suporta, at susunod na hakbang.")]}
  ];
}
import type { IlawContent, IlawSession } from "./learning-workspaces";

export function lessonValue(plan: IlawContent, session: IlawSession, field: LessonField) {
  return String((field.scope === "plan" ? plan[field.key as keyof IlawContent] : session[field.key as keyof IlawSession]) ?? "");
}

export function lessonHeader(plan: IlawContent, teacher: string) {
  const fil = filipinoSubject(plan.subject) || plan.language.trim().toLowerCase() === "filipino";
  const t = (en: string, tl: string) => fil ? tl : en;
  return {
    fil,
    name: t("Daily Lesson Plan","Pang-araw-araw na Banghay-Aralin"),
    agency: t("Republic of the Philippines · Department of Education","Republika ng Pilipinas · Kagawaran ng Edukasyon"),
    division: t("Region XI · Schools Division of Davao del Norte","Rehiyon XI · Sangay ng mga Paaralan ng Davao del Norte"),
    rows: [
      [t("Teacher","Guro"),teacher],
      [t("Learning area","Asignatura"),plan.subject],
      [t("Grade and section","Baitang at seksiyon"),[plan.grade_level,plan.section].filter(Boolean).join(" · ")],
      [t("Term / week","Termino / linggo"),plan.term_no+" / "+plan.week_no],
      [t("Teaching date","Petsa ng pagtuturo"),plan.lesson_date || "—"],
      [t("Time per session","Tagal ng bawat sesyon"),plan.duration_minutes+t(" minutes"," minuto")],
      [t("Language of instruction","Wikang panturo"),filipinoSubject(plan.subject) ? "Filipino" : plan.language]
    ]
  };
}
