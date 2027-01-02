import assert from "node:assert/strict";
import { test } from "node:test";
import {
  birthBand,
  cleanProfile,
  PROFILE_LIMITS,
  profileError,
  profileLength,
  toProfileCard,
} from "../src/index.ts";

const NAME = "김한바퀴";
const introduction = (text: string) => ({ idealType: "", introduction: text });
const idealType = (text: string) => ({ idealType: text, introduction: "" });

test("a profile is trimmed and keeps single empty lines", () => {
  assert.deepEqual(
    cleanProfile({ idealType: "\n 다정한 분 ", introduction: "  첫 줄\r\n\r\n\r\n\r\n둘째 줄 \n" }),
    { idealType: "다정한 분", introduction: "첫 줄\n\n둘째 줄" }
  );
});

test("each part has its own limit, counted in code points", () => {
  assert.deepEqual(PROFILE_LIMITS, { idealType: 100, introduction: 300 });
  assert.equal(profileError(introduction("가".repeat(300)), NAME), null);
  assert.match(profileError(introduction("가".repeat(301)), NAME) ?? "", /300자/);
  assert.equal(profileError(idealType("가".repeat(100)), NAME), null);
  assert.match(profileError(idealType("가".repeat(101)), NAME) ?? "", /100자/);
  assert.equal(profileLength("😀".repeat(300)), 300);
  assert.equal(profileError(introduction("😀".repeat(300)), NAME), null);
  assert.equal(profileError(introduction(` ${"가".repeat(300)} `), NAME), null);
});

test("an empty profile is valid", () => {
  assert.equal(profileError({ idealType: "", introduction: "" }, NAME), null);
});

test("a mobile number is refused in every usual spelling and in both parts", () => {
  for (const phone of [
    "01012345678",
    "010-1234-5678",
    "010 1234 5678",
    "010.1234.5678",
    "(010) 1234-5678",
    "010–1234–5678",
    "010\n1234\n5678",
    "010/1234/5678",
    "０１０-１２３４-５６７８",
    "+82 10-1234-5678",
    "+82 (0)10-1234-5678",
    "011-123-4567",
    "010 1234 56 78",
    "010    1234    5678",
    "010 ----- 1234 ..... 5678",
    "0 1 0 1 2 3 4 5 6 7 8",
    "010\n\n\n\n1234-5678",
    "010-1234-5678 3",
  ]) {
    assert.match(profileError(introduction(`연락은 ${phone}로`), NAME) ?? "", /번호/, phone);
    assert.match(profileError(idealType(phone), NAME) ?? "", /번호/, phone);
  }
});

test("normal numbers are accepted", () => {
  for (const text of [
    "2019년에 10km를 50분에 뛰었어요.",
    "1993-05-05에 태어났어요.",
    "2010 2015 2020 2025년에 이사했어요.",
    "영화를 1,000편 봤어요.",
    "2010 1234 5678",
    "01.10에 시작해서 03.15에 끝났어요.",
  ])
    assert.equal(profileError(introduction(text), NAME), null, text);
});

test("the own name is refused, but a short name can be part of a word", () => {
  assert.match(profileError(introduction("저는 김한바퀴예요."), NAME) ?? "", /이름/);
  assert.match(profileError(idealType("김 한바퀴를 좋아할 분"), NAME) ?? "", /이름/);
  assert.match(profileError(introduction("Call me Alice Kim"), "ALICE KIM") ?? "", /이름/);
  assert.equal(profileError(introduction("이상형은 다정한 분이에요."), "이상"), null);
  assert.equal(profileError(introduction("𠮷민한 분"), "𠮷민"), null);
});

test("the card has no name, phone number or ID", () => {
  const member = {
    birthYear: 1993,
    education: { checked: false, level: "대졸" } as const,
    id: "secret-id",
    jobChecked: true,
    jobGroup: "IT·데이터",
    jobTitle: "데이터 분석가",
    maritalChecked: true,
    name: NAME,
    phone: "01012345678",
  };
  assert.deepEqual(toProfileCard(member, { idealType: "나", introduction: "가" }), {
    birthBand: birthBand(1993),
    education: { checked: false, level: "대졸" },
    idealType: "나",
    introduction: "가",
    jobChecked: true,
    jobGroup: "IT·데이터",
    maritalChecked: true,
  });
});
