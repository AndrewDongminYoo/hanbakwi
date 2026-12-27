import { FAQ } from "@hanbakwi/domain";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "자주 묻는 질문" };

export default function Page() {
  return (
    <div className="narrow">
      <h1>자주 묻는 질문</h1>
      {FAQ.map((group) => (
        <section key={group.title}>
          <h2>{group.title}</h2>
          {group.items.map((item) => (
            <details className="faq" key={item.q}>
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
        </section>
      ))}
    </div>
  );
}
