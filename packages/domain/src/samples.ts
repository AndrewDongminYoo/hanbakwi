// Written by apps/web/scripts/make-samples.ts. Do not edit the list by hand.

/** A document of a fictional person. Nothing else can be submitted. */
export interface Sample {
  id: string;
  sha256: string;
  title: string;
}

export const SAMPLES: readonly Sample[] = [
  {
    id: "family-single",
    sha256: "1d0ab4f821aabaa591de5968fcf89d24533393897005816c93f03a61c62bbd35",
    title: "가족관계증명서 · 배우자 없음",
  },
  {
    id: "family-married",
    sha256: "3aa85806cdeaf81f995f2716f76a863ae60c16720945b7ee5b9fb73defe45c7d",
    title: "가족관계증명서 · 배우자 있음",
  },
  {
    id: "job-data",
    sha256: "c71d01ea13dff3b3a5adfbd4b1d4509f59c2e3240dbf239ae72a6310aaf26ebe",
    title: "재직증명서 · 앱 개발자",
  },
  {
    id: "job-teaching",
    sha256: "884123af4fe0b598c3bd973cdc6fa5373d9ea60756f4072d93f6362f4da07815",
    title: "재직증명서 · 초등학교 교사",
  },
  {
    id: "job-finance",
    sha256: "28ec1288fd9a168601fc4a3f2e98140cdfe12f5803fcf9b474099b48284b3656",
    title: "재직증명서 · 은행원",
  },
  {
    id: "job-marketing",
    sha256: "da8b066f3c6dc8b63ad072b32bc9a0520491505ad64f10d6c07b8a697129c43e",
    title: "재직증명서 · 마케터",
  },
  {
    id: "job-design",
    sha256: "2b54ecdd26081b1993d80dba1e4e4290aa5be0eca30140b507cb39880e50dfa2",
    title: "재직증명서 · 그래픽 디자이너",
  },
  {
    id: "job-medical",
    sha256: "5bbd0e2ddef995977796a6605708ef9249d95bbea992c852ee08867c01feb9a8",
    title: "재직증명서 · 간호사",
  },
  {
    id: "job-engineering",
    sha256: "34d4f2eb541cdca7abd2c6684fd7589188ebf45a31256bbce10623387f36f5c5",
    title: "재직증명서 · 기계 설계 기사",
  },
  {
    id: "job-public",
    sha256: "3750e741450ea7f6c3dfa3e1bcbc3a140e88c3d3ac46ae3e133eb93cb2450164",
    title: "재직증명서 · 구청 주무관",
  },
  {
    id: "job-legal",
    sha256: "3fa9e140e12b2d805a74c6b8d60b2f7fc8f8c93e242d6d0d5785a861ff7e9fb9",
    title: "재직증명서 · 변호사",
  },
  {
    id: "job-research",
    sha256: "bdfd5d66251bba19d2f27324cbd6efe156faa73037202b506c0e444581d3a697",
    title: "재직증명서 · 연구원",
  },
  {
    id: "job-office",
    sha256: "9bc852027d9badb516f927d8da1082f96922db792bbebe5ffdb2564104b171d6",
    title: "재직증명서 · 인사 담당자",
  },
  {
    id: "job-sales",
    sha256: "bb65cb7a84382c364ea8da9dfd292209875a5bd55b875758b5a9bb2553690776",
    title: "재직증명서 · 해외 영업 담당자",
  },
  {
    id: "job-service",
    sha256: "9c7deba2d3f12a7e21a6d46006142a47b8b60591db85c53f1e236753f7e39845",
    title: "재직증명서 · 제과점 대표",
  },
  {
    id: "job-other",
    sha256: "c9377fb0a8109cfac596da61fcd2b8c58395d580e55f16278546852910eecca1",
    title: "재직증명서 · 농업인",
  },
  {
    id: "education-high",
    sha256: "72adf59e49291c204850f0c3a7b72f86dac2d1b6c61235f24608bb7749ca59ec",
    title: "졸업증명서 · 고졸",
  },
  {
    id: "education-college",
    sha256: "9000363617191fe2b7f0d50b94b4fe98cc98e1d48ab69e8bb79863262f263fdd",
    title: "졸업증명서 · 전문대졸",
  },
  {
    id: "education-university",
    sha256: "3efbc4c07e42e0ce5fe54fdbe54d20712085b33ac342c791913402c9ac1a2014",
    title: "졸업증명서 · 대졸",
  },
  {
    id: "education-graduate",
    sha256: "2db9fabbc3b02d599165600ce136c211210b9a37a388adbad3e3462b678f1e94",
    title: "졸업증명서 · 대학원졸",
  },
  {
    id: "blurred",
    sha256: "012b822f75790506877d09e0813338e39d8d0924eed471c8a3ae61a37753a695",
    title: "내용을 읽을 수 없는 서류",
  },
];

export const sampleById = (id: string) => SAMPLES.find((s) => s.id === id) ?? null;

const CODE_PREFIX = "hanbakwi-sample:";
/** The text of the printed QR code. */
export const sampleCode = (sample: Sample) => `${CODE_PREFIX}${sample.id}`;
export const samplePath = (sample: Sample) => `/samples/${sample.id}.png`;

export function sampleOfCode(text: string): Sample | null {
  if (!text.startsWith(CODE_PREFIX)) return null;
  return sampleById(text.slice(CODE_PREFIX.length));
}
