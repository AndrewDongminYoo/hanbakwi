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
    sha256: "3b14081345aa7157404788b4aa6f508aeb9559157ffbbcfba07a8e5d1fb7addd",
    title: "재직증명서 · 앱 개발자",
  },
  {
    id: "job-teaching",
    sha256: "05bea4eb0b29b3948c5b0c5329e282e5bf9d3530582ac79aa80fa602478bf263",
    title: "재직증명서 · 초등학교 교사",
  },
  {
    id: "job-finance",
    sha256: "20a73a51440baf8f3f6f509f4c6cc96a64c59a140b17495ef4af9dafbd3b4092",
    title: "재직증명서 · 회계사",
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
    sha256: "71f14a734304a3a4f2cabdcfe912a181e3b50feb67cb616cf97c7712d717754d",
    title: "재직증명서 · 간호사",
  },
  {
    id: "job-engineering",
    sha256: "b8fc90a0d5f6df4d3839dc8c2446dbada732b5e39fb7366071b82a7acd8aeb32",
    title: "재직증명서 · 기계 설계 기사",
  },
  {
    id: "job-public",
    sha256: "0ba218cf23ac57471952b42bfb3569450be97ee2d2a5395a724423e3440f7047",
    title: "재직증명서 · 사서",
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
