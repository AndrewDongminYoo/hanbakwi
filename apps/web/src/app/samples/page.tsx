import { samplePath, SAMPLES } from "@hanbakwi/domain";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "견본 서류" };

export default function Page() {
  return (
    <>
      <h1>견본 서류</h1>
      <p>
        인증을 체험할 때 쓰는 가상의 서류예요. 사람과 기관은 모두 실제로 없어요. 앱에는 이 견본만 낼
        수 있으니, 실제 서류는 올리지 마세요.
      </p>
      <p className="muted">
        파일을 받아 앱에서 고르거나, 인쇄하거나 다른 화면에 띄워 앱으로 QR 코드를 찍어 주세요.
      </p>
      <div className="grid">
        {SAMPLES.map((s) => (
          <section className="sample" key={s.id}>
            {/* A converted image would have other bytes, and the app would refuse it. */}
            <img alt="" height={1120} loading="lazy" src={samplePath(s)} width={800} />
            <h2>{s.title}</h2>
            <a className="button light" download href={samplePath(s)}>
              내려받기<span className="sr-only"> {s.title}</span>
            </a>
          </section>
        ))}
      </div>
    </>
  );
}
