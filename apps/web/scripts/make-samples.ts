/**
 * Draws the sample documents with the installed Chrome and writes their list.
 * Run it by hand: node scripts/make-samples.ts. Other fonts change the bytes,
 * so the files are committed and the build does not run it.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderSVG } from "uqr";

const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = join(import.meta.dirname, "../public/samples");
const LIST = join(import.meta.dirname, "../../../packages/domain/src/samples.ts");

interface Draft {
  blurred?: boolean;
  id: string;
  rows: Array<[string, string]>;
  title: string;
}

const job = (id: string, group: string, title: string, company: string, name: string): Draft => ({
  id: `job-${id}`,
  rows: [
    ["이름", name],
    ["회사", company],
    ["직업", title],
    ["직군", group],
    ["재직 상태", "재직 중"],
  ],
  title: `재직증명서 · ${title}`,
});
const school = (id: string, level: string, place: string, name: string): Draft => ({
  id: `education-${id}`,
  rows: [
    ["이름", name],
    ["학교", place],
    ["최종 학력", level],
    ["상태", "졸업"],
  ],
  title: `졸업증명서 · ${level}`,
});
const family = (id: string, spouse: string, name: string, title: string): Draft => ({
  id: `family-${id}`,
  rows: [
    ["본인", name],
    ["부", "견본 아버지"],
    ["모", "견본 어머니"],
    ["배우자", spouse],
  ],
  title: `가족관계증명서 · ${title}`,
});

/** A new content needs a new ID, because an old print still has the QR code of the old one. */
const DRAFTS: Draft[] = [
  family("single", "기록 없음", "견본 하나", "배우자 없음"),
  family("married", "견본 배우자", "견본 둘", "배우자 있음"),
  job("data", "IT·데이터", "앱 개발자", "가상소프트", "견본 셋"),
  job("teaching", "교육", "초등학교 교사", "가상초등학교", "견본 넷"),
  job("bank", "금융·보험", "은행원", "가상은행", "견본 다섯"),
  job("marketing", "기획·마케팅", "마케터", "가상기획", "견본 여섯"),
  job("design", "디자인·콘텐츠", "그래픽 디자이너", "가상디자인", "견본 일곱"),
  job("medical", "의료·보건", "간호사", "가상병원", "견본 여덟"),
  job("engineering", "엔지니어·제조·건설", "기계 설계 기사", "가상정밀", "견본 아홉"),
  job("civil", "공무원·공공기관", "구청 주무관", "가상구청", "견본 열"),
  job("legal", "법률·세무·회계", "변호사", "가상법무법인", "견본 열여섯"),
  job("research", "연구", "연구원", "가상연구소", "견본 열일곱"),
  job("office", "경영·사무", "인사 담당자", "가상상사", "견본 열여덟"),
  job("sales", "영업·유통", "해외 영업 담당자", "가상무역", "견본 열아홉"),
  job("service", "서비스·자영업", "제과점 대표", "가상제과", "견본 스물"),
  job("other", "기타", "농업인", "가상농장", "견본 스물하나"),
  school("high", "고졸", "가상고등학교", "견본 열하나"),
  school("college", "전문대졸", "가상전문대학", "견본 열둘"),
  school("university", "대졸", "가상대학교", "견본 열셋"),
  school("graduate", "대학원졸", "가상대학원", "견본 열넷"),
  {
    ...school("blurred", "대졸", "가상대학교", "견본 열다섯"),
    blurred: true,
    id: "blurred",
    title: "내용을 읽을 수 없는 서류",
  },
];

const page = (d: Draft) => `<!doctype html><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0 }
  body { background: #fff; color: #2b2622; font: 30px/1.5 "Apple SD Gothic Neo", sans-serif; height: 1120px; padding: 48px; width: 800px }
  .mark { background: #ffe2d6; border-radius: 16px; color: #a03a12; font-size: 32px; font-weight: 700; padding: 18px; text-align: center }
  h1 { font-size: 44px; margin: 44px 0 28px }
  .rows { ${d.blurred ? "filter: blur(13px);" : ""} }
  .row { border-bottom: 2px solid #e8e1da; display: flex; padding: 16px 0 }
  .row b { color: #7a6f66; flex: 0 0 200px; font-weight: 500 }
  .foot { align-items: center; bottom: 48px; display: flex; gap: 28px; left: 48px; position: absolute; right: 48px }
  .foot svg { height: 210px; width: 210px }
  .foot p { color: #7a6f66; font-size: 24px }
</style><div class="mark">견본 · 실제 서류가 아니에요</div>
<h1>${d.title.split(" · ")[0]} 견본</h1>
<div class="rows">${d.rows.map(([k, v]) => `<div class="row"><b>${k}</b><span>${v}</span></div>`).join("")}</div>
<div class="foot">${renderSVG(`hanbakwi-sample:${d.id}`, { border: 2 })}<p>한바퀴 데모에서만 쓰는 가상의 서류예요.<br>사람과 기관은 모두 실제로 없어요.</p></div>`;

const work = mkdtempSync(join(tmpdir(), "samples-"));
mkdirSync(OUT, { recursive: true });
const list = DRAFTS.map((d) => {
  const html = join(work, `${d.id}.html`);
  const png = join(OUT, `${d.id}.png`);
  writeFileSync(html, page(d));
  execFileSync(
    CHROME,
    [
      "--headless",
      "--hide-scrollbars",
      `--user-data-dir=${join(work, "profile")}`,
      `--screenshot=${png}`,
      "--window-size=800,1120",
      `file://${html}`,
    ],
    { stdio: "ignore", timeout: 30_000 }
  );
  const bytes = readFileSync(png);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  return { id: d.id, sha256, title: d.title };
});
rmSync(work, { force: true, recursive: true });

writeFileSync(
  LIST,
  `// Written by apps/web/scripts/make-samples.ts. Do not edit the list by hand.

/** A document of a fictional person. Nothing else can be submitted. */
export interface Sample {
  id: string;
  sha256: string;
  title: string;
}

export const SAMPLES: readonly Sample[] = ${JSON.stringify(list, null, 2).replace(/"(\w+)":/g, "$1:")};

export const sampleById = (id: string) => SAMPLES.find((s) => s.id === id) ?? null;

const CODE_PREFIX = "hanbakwi-sample:";
/** The text of the printed QR code. */
export const sampleCode = (sample: Sample) => \`\${CODE_PREFIX}\${sample.id}\`;
export const samplePath = (sample: Sample) => \`/samples/\${sample.id}.png\`;

export function sampleOfCode(text: string): Sample | null {
  if (!text.startsWith(CODE_PREFIX)) return null;
  return sampleById(text.slice(CODE_PREFIX.length));
}
`
);
