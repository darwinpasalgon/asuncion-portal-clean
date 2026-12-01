const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const ts=require("typescript");
const React=require("react");
const {renderToStaticMarkup}=require("react-dom/server");

function render(report) {
  const source=fs.readFileSync(path.join(__dirname,"../components/portal/top-visitors-card.tsx"),"utf8");
  const mod={exports:{}};
  const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true,target:ts.ScriptTarget.ES2022}}).outputText;
  vm.runInNewContext(code,{module:mod,exports:mod.exports,require(name){
    if(name.endsWith(".module.css"))return new Proxy({},{get:(_,key)=>key==="__esModule"?false:String(key)});
    if(name==="lucide-react")return new Proxy({},{get:()=>props=>React.createElement("svg",props)});
    return require(name);
  }});
  return renderToStaticMarkup(React.createElement(mod.exports.TopVisitorsView,{report,loading:false,error:"",onRefresh(){}}));
}
const list=(prefix,count)=>Array.from({length:count},(_,i)=>({rank:i+1,full_name:prefix+" "+(i+1),visit_days:3,is_you:false}));
const report=()=>({period_start:"2026-11-02",period_end:"2026-12-01",tracking_started_on:"2026-11-24",visitors:list("Legacy staff visitor",1),teachers:list("Teacher",7),students:list("Learner",2)});

test("the dashboard renders teachers and students in separately labelled rankings",()=>{
  const html=render(report());
  const teacherSection=html.match(/<section[^>]*aria-labelledby="portal-visitors-teachers-heading"[\s\S]*?<\/section>/)?.[0];
  const studentSection=html.match(/<section[^>]*aria-labelledby="portal-visitors-students-heading"[\s\S]*?<\/section>/)?.[0];
  assert.ok(teacherSection);assert.ok(studentSection);
  assert.match(teacherSection,/Top 20 Teachers/);assert.match(studentSection,/Top 20 Students/);
  assert.match(teacherSection,/Teacher 1/);assert.doesNotMatch(teacherSection,/Learner/);
  assert.match(studentSection,/Learner 1/);assert.doesNotMatch(studentSection,/Teacher [0-9]/);
  assert.doesNotMatch(html,/Legacy staff visitor/);
  assert.match(teacherSection,/View all 7 teachers/);
  assert.doesNotMatch(teacherSection,/Teacher 6/);
  assert.match(teacherSection,/aria-controls="portal-visitors-teachers-list"/);
});
test("the two groups have independent empty states",()=>{
  const data=report();data.students=[];
  const html=render(data);
  assert.match(html,/Teacher 1/);
  assert.match(html,/Students will appear here as they visit the portal/);
  assert.doesNotMatch(html,/Teachers will appear here as they visit the portal/);
});
test("visitor names remain escaped and the signed-in member marker stays in their group",()=>{
  const data=report();data.students[0].full_name="<script>privateAttack()</script>";data.students[0].is_you=true;
  const html=render(data);
  assert.doesNotMatch(html,/<script>/);
  assert.match(html,/&lt;script&gt;privateAttack\(\)&lt;\/script&gt;/);
  const studentSection=html.match(/<section[^>]*aria-labelledby="portal-visitors-students-heading"[\s\S]*?<\/section>/)?.[0];
  assert.match(studentSection,/>You<\/span>/);
});
