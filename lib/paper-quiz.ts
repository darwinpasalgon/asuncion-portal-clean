export const choices = ["A", "B", "C", "D"];
export const maxItems = 20;
export type Point = { x: number; y: number };
type Pixels = { width: number; height: number; data: Uint8ClampedArray };

// Coordinates are measured inside the rectangle formed by the four printed dots.
export const gridWidth = 360;
export const gridHeight = 640;
export function bubble(row: number, column: number): Point {
  return { x: 90 + column * 66, y: 40 + row * 30 };
}

export function sheetMarkup() {
  const text = (x: number, y: number, value: string) => `<text x="${x}" y="${y}">${value}</text>`;
  const circle = (point: Point, radius: number, fill: string) =>
    `<circle cx="${point.x}" cy="${point.y}" r="${radius}" stroke="black" fill="${fill}"/>`;
  const rows = Array.from({ length: maxItems }, (_, row) =>
    text(20, bubble(row, 0).y + 5, String(row + 1)) +
    choices.map((_, col) => circle(bubble(row, col), 8, "white")).join(""));
  const corners = [[0,0],[gridWidth,0],[gridWidth,gridHeight],[0,gridHeight]];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 460 800" font-family="Arial,sans-serif" font-size="14">
    ${text(50,30,"Asuncion National High School")}
    ${text(50,55,"Paper quiz · Fill one circle per question.")}
    ${text(50,81,"Name: ______________________________")}
    ${text(50,105,"Class / quiz: _________________________")}
    <g transform="translate(50 133)">${corners.map(([x,y])=>circle({x,y},6,"black")).join("")}
    ${choices.map((choice,col)=>text(bubble(0,col).x-5,19,choice)).join("")}${rows.join("")}</g></svg>`;
}

export function readSheet(image: Pixels, corners: Point[], count: number): string[] {
  if (corners.length !== 4 || count < 1 || count > maxItems) throw new Error("Check the sheet and answer key.");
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
    const u=x/gridWidth, v=y/gridHeight, w=1+g*u+h*v;
    const px=Math.round((a.x+((1+g)*b.x-a.x)*u+((1+h)*d.x-a.x)*v)/w);
    const py=Math.round((a.y+((1+g)*b.y-a.y)*u+((1+h)*d.y-a.y)*v)/w);
    const i=4*(py*image.width+px);
    return (image.data[i]+image.data[i+1]+image.data[i+2])/3;
  }
  return Array.from({length:count},(_,row)=>{
    const ink=choices.map((_,col)=>{
      const {x,y}=bubble(row,col);
      let center=0, paper=0;
      for(const offset of [-3,0,3]) {
        for(const vertical of [-3,0,3]) center+=light(x+offset,y+vertical);
        paper+=light(x-12,y+offset)+light(x+12,y+offset);
      }
      return 1-(center/9)/Math.max(1,paper/6);
    });
    const marked=ink.map((value,index)=>value>0.32?index:-1).filter(i=>i>=0);
    if(marked.length!==1 || ink.some((value,i)=>i!==marked[0] && value>0.16)) return "?";
    return choices[marked[0]];
  });
}
