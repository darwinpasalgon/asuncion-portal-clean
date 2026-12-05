export const choices = ["A", "B", "C", "D"];
export const maxItems = 100;
export const assessmentTypes = ["Quiz", "Summative Assessment", "Term Examination"] as const;
export type AssessmentType = typeof assessmentTypes[number];
export function validItemCount(count: number) { return Number.isInteger(count) && count >= 1 && count <= maxItems; }
export type Point = { x: number; y: number };
type Pixels = { width: number; height: number; data: Uint8ClampedArray };

// Coordinates are measured inside the rectangle formed by the four printed dots.
export const gridWidth = 360;
export const gridHeight = 640;
export function sheetLayout(count: number) {
  if (!validItemCount(count)) throw new Error("Choose 1–100 items.");
  if (count <= 20) return { width: gridWidth, height: gridHeight, blocks: 1, rows: 20 };
  const blocks = count <= 50 ? 2 : 4;
  const rows = Math.ceil(count / blocks);
  return { width: blocks * 190, height: 75 + rows * 36, blocks, rows };
}
export function bubble(row: number, column: number, count = 20): Point {
  const layout = sheetLayout(count);
  if (count <= 20) return { x: 90 + column * 66, y: 40 + row * 30 };
  return { x: Math.floor(row / layout.rows) * 190 + 48 + column * 40,
    y: 58 + (row % layout.rows) * 36 };
}
function xml(value: string) {
  const entities: Record<string,string> = {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"};
  return value.replace(/[&<>"']/g, c => entities[c] ?? c);
}
export function sheetMarkup(count = 20, type: AssessmentType = "Quiz") {
  const layout = sheetLayout(count);
  const text = (x: number, y: number, value: string, center = false) => '<text x="'+x+'" y="'+y+'"'+(center?' text-anchor="middle"':'')+'>'+xml(value)+'</text>';
  const circle = (point: Point, radius: number, fill: string) =>
    '<circle cx="'+point.x+'" cy="'+point.y+'" r="'+radius+'" stroke="black" fill="'+fill+'"/>';
  const rows = Array.from({ length: count }, (_, row) =>
    text(count <= 20 ? 20 : Math.floor(row/layout.rows)*190+8, bubble(row, 0, count).y + 5, String(row + 1)) +
    choices.map((_, col) => circle(bubble(row, col, count), 8, "white")).join(""));
  const corners = [[0,0],[layout.width,0],[layout.width,layout.height],[0,layout.height]];
  const headers=Array.from({length:layout.blocks},(_,block)=>choices.map((choice,col)=>text(bubble(block*layout.rows,col,count).x, count<=20?19:32,choice,true)).join("")).join("");
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+(layout.width+60)+' '+(layout.height+150)+'" font-family="Arial,sans-serif" font-size="14">'+
    '<rect width="100%" height="100%" fill="#fff"/>'+
    text(30,24,"Asuncion National High School")+
    text(30,45,type+" · "+count+" items · Shade one circle per item.")+
    text(30,70,"Name: ______________________________")+
    text(30,92,"Section / Subject: _____________________")+
    '<g transform="translate(30 115)">'+corners.map(([x,y])=>circle({x,y},6,"black")).join("")+
    headers+rows.join("")+'</g></svg>';
}

export function readSheet(image: Pixels, corners: Point[], count: number): string[] {
  if (corners.length !== 4 || !validItemCount(count)) throw new Error("Check the sheet and answer key.");
  const layout = sheetLayout(count);
  if (corners.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.y<0||p.x>=image.width||p.y>=image.height)) throw new Error("Keep all four dots inside the photo.");
  for (let i = 0; i < 4; i++) {
    const p = corners[i], q = corners[(i+1)%4], r = corners[(i+2)%4];
    if ((q.x-p.x)*(r.y-q.y)-(q.y-p.y)*(r.x-q.x) < 1000)
      throw new Error("Tap the four dots clockwise from the printed top left. Use a closer photo if needed.");
  }
  // Project a unit square onto the photographed quadrilateral, including perspective.
  const [a,b,c,d] = corners;
  const dx1=b.x-c.x, dx2=d.x-c.x, dy1=b.y-c.y, dy2=d.y-c.y;
  const dx3=a.x-b.x+c.x-d.x, dy3=a.y-b.y+c.y-d.y;
  const det=dx1*dy2-dx2*dy1;
  const g=(dx3*dy2-dx2*dy3)/det, h=(dx1*dy3-dx3*dy1)/det;
  function light(x: number,y: number) {
    const u=x/layout.width, v=y/layout.height, w=1+g*u+h*v;
    const px=Math.round((a.x+((1+g)*b.x-a.x)*u+((1+h)*d.x-a.x)*v)/w);
    const py=Math.round((a.y+((1+g)*b.y-a.y)*u+((1+h)*d.y-a.y)*v)/w);
    if (px<0||py<0||px>=image.width||py>=image.height||!Number.isFinite(px)||!Number.isFinite(py)) return NaN;
    const i=4*(py*image.width+px);
    return (image.data[i]+image.data[i+1]+image.data[i+2])/3;
  }
  return Array.from({length:count},(_,row)=>{
    const ink=choices.map((_,col)=>{
      const {x,y}=bubble(row,col,count);
      let center=0, paper=0;
      for(const offset of [-3,0,3]) {
        for(const vertical of [-3,0,3]) center+=light(x+offset,y+vertical);
        paper+=light(x-12,y+offset)+light(x+12,y+offset);
      }
      return 1-(center/9)/Math.max(1,paper/6);
    });
    if (ink.some(value=>!Number.isFinite(value))) return "?";
    const marked=ink.map((value,index)=>value>0.32?index:-1).filter(i=>i>=0);
    if(marked.length!==1 || ink.some((value,i)=>i!==marked[0] && value>0.16)) return "?";
    return choices[marked[0]];
  });
}
