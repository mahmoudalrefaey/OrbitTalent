import { describe, expect, it } from "vitest";
import { onlyCode, typedPhone, withCode } from "@/lib/dial-codes";
import { ageOf } from "../profile/dates";
import { COUNTRIES } from "../profile/model";
import { firstOpen, plainDigits, problem, toSend, type Answers } from "./answers";

const DONE: Answers = {
  birth: "1997-05-04",
  gender: "male",
  nationality: "Egypt",
  country: "Egypt",
  city: "Cairo",
  phone: "+20 100 555 0101",
  military: "",
  marital: "",
};

describe("the country's code", () => {
  it("is known for every country in the list", () => {
    expect(COUNTRIES.filter((c) => !/^\+\d[\d ]{0,5} $/.test(withCode(c, "")))).toEqual([]);
  });
  it("follows the country until a number is typed", () => {
    expect(withCode("Bahamas", "+20 ")).toBe("+1 242 ");
    expect(withCode("Egypt", "+1 242 ")).toBe("+20 ");
    expect(withCode("Egypt", "+966 50 000 0000")).toBe("+966 50 000 0000");
    expect(withCode("", "+20 ")).toBe("");
    expect([onlyCode("+20 "), onlyCode(""), onlyCode("+20 1")]).toEqual([true, true, false]);
  });
});

describe("typing a phone number", () => {
  it.each([
    ["+20 ", "1+20 ", "+20 1"],
    ["+20 ", "+20 1", "+20 1"],
    ["+20 ", "+966500000000+20 ", "+966500000000"],
    ["+20 1", "2+20 1", "2+20 1"],
    ["+20 ", "+20", "+20"],
    ["", "0100", "0100"],
  ])("%j then %j gives %j", (before, now, result) => {
    expect(typedPhone(before, now)).toBe(result);
  });
});

describe("ageOf", () => {
  it("counts from the birthday, and refuses days that don't exist", () => {
    const today = new Date(2026, 5, 15);
    expect(ageOf("2008-06-15", today)).toBe(18);
    expect(ageOf("2008-06-16", today)).toBe(17);
    expect(ageOf("1997-02-31", today)).toBeNull();
    expect(ageOf("1997--04", today)).toBeNull();
  });
});

describe("the answers of step 2", () => {
  it("need everything but military service and marital status", () => {
    const keys = Object.keys(DONE) as (keyof Answers)[];
    const needed = keys.filter((k) => problem(k, { ...DONE, [k]: "" }));
    expect(needed).toEqual(["birth", "gender", "nationality", "country", "city", "phone"]);
    expect(keys.filter((k) => problem(k, DONE))).toEqual([]);
  });
  it.each(["+20 ", "call me", "123", "+20 100 555 0101 ext nine", "+1234567890123456"])("refuse the phone %s", (phone) => {
    expect(problem("phone", { ...DONE, phone })).not.toBe("");
  });
  it("go on where someone stopped", () => {
    expect(firstOpen({ ...DONE, birth: "" })).toBe(0);
    expect(firstOpen({ ...DONE, phone: "" })).toBe(1);
    expect(firstOpen(DONE)).toBe(2);
  });
  it("send one part at a time, and nothing about military service for women", () => {
    expect(toSend(1, { ...DONE, city: "  New   Cairo " })).toEqual({ country: "Egypt", city: "New Cairo", phone: DONE.phone });
    expect(toSend(2, { ...DONE, military: "completed" })).toEqual({ military: "completed", marital: "" });
    expect(toSend(2, { ...DONE, gender: "female", military: "completed" })).toEqual({ marital: "" });
  });
  it("read Arabic digits", () => {
    expect(plainDigits("+٢٠ ۱۰۰")).toBe("+20 100");
  });
});
