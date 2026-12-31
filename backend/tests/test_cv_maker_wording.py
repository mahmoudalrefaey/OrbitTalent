"""Better wording for a CV: nothing the person didn't say gets through, whatever the AI answers."""

import json
from pathlib import Path

import pytest

from app.services.cv_maker import wording as w

CASES = json.loads((Path(__file__).parent / "wording_cases.json").read_text(encoding="utf-8"))

JOB = w.Piece("work:1", "Job: Developer, Delta Soft", "worked on api. helped in code review")
TRUE = "Worked on the API\nHelped in code review"


class FakeAI:
    """Plays back rewrites, one dict per round, and reviews."""

    def __init__(self, *rounds: dict[str, str], reviews=(), question=""):
        self.rounds, self.reviews, self.question = list(rounds), list(reviews), question
        self.prompts: list[str] = []

    def __call__(self, system, prompt, schema):
        self.prompts.append(prompt)
        if schema is w.Rewrite:
            return w.Rewrite(
                parts=[
                    {"id": i, "lines": t.split("\n"), "question": self.question}
                    for i, t in self.rounds.pop(0).items()
                ]
            )
        return w.Review(parts=self.reviews.pop(0) if self.reviews else [])


def test_a_true_rewrite_is_used():
    ai = FakeAI({"work:1": f"• {TRUE}"}, question=" How many  people? ")
    assert w.reword(ai, [JOB]) == [w.Reworded("work:1", TRUE, "How many people?")]
    assert len(ai.prompts) == 2


@pytest.mark.parametrize(
    "said, new",
    [
        ("sold clothes", "Sold clothes to 40 customers"),
        ("sold clothes", "Sold thousands of clothes"),
        ("sold clothes", "Sold clothes daily"),
        ("sold clothes", "Sold clothes at Zara"),
        ("helped the team", "Senior member who helped the team"),
        ("report was 40 seconds now 2", "Made a report faster"),
        ("sold clothes", "بعت الملابس"),
        ("بعت الملابس", "Sold clothes"),
        ("بعت الملابس", "بعت الملابس لعدد 40 عميلًا"),
        ("بعت الملابس", "بعت آلاف الملابس"),
        ("بعت الملابس", "بعت الملابس يوميًا"),
        ("ساعدت الفريق", "مدير ساعد الفريق"),
    ],
)
def test_rules_stop_what_was_never_said(said, new):
    assert w.untrue(w.Piece("work:1", "Job: Worker", said), new)


@pytest.mark.parametrize(
    "said, new",
    [
        ("took orders, opened the cafe", "Opened the cafe\nTook orders"),
        ("used postgres", "Used PostgreSQL"),
        ("team of five", "Worked in a team of 5"),
        ("every month did the count", "Did the monthly count"),
        ("قدت فريق من خمس اشخاص", "قدت فريقًا من 5 أشخاص"),
        ("تقرير كان ٤٠ ثانيه بقي 2 ثانيه", "خفضت وقت التقرير من 40 ثانية إلى ثانيتين"),
        ("بعمل الجرد كل شهر", "أجريت الجرد شهريًا"),
        ("درست للصف الرابع", "درّست الصف الرابع"),
    ],
)
def test_the_same_fact_in_better_words_is_fine(said, new):
    assert w.untrue(w.Piece("work:1", "Job: Worker", said), new) == []


@pytest.mark.parametrize("case", CASES, ids=lambda c: f"{c['id']}-{c['text'][:12]}")
def test_a_persons_own_words_always_pass_the_rules(case):
    assert w.untrue(w.Piece(**case), case["text"]) == []


def test_an_invention_gets_one_more_try_and_is_told_why():
    ai = FakeAI({"work:1": "Led 9 people"}, {"work:1": TRUE})
    assert w.reword(ai, [JOB])[0].text == TRUE
    assert "Led 9 people" in ai.prompts[1] and "9" in ai.prompts[1]


def test_what_the_second_ai_finds_is_stopped_too():
    found = [{"id": "work:1", "added": ["Led code reviews"], "lost": []}]
    led = "Worked on the API\nLed code reviews"
    ai = FakeAI({"work:1": led}, {"work:1": led}, reviews=[found, found])
    assert w.reword(ai, [JOB]) == [w.Reworded("work:1", "")]


def test_a_part_the_ai_leaves_out_keeps_the_persons_words():
    other = w.Piece("work:2", "Job: Waiter", "served tables")
    ai = FakeAI({"work:1": TRUE}, {})
    assert [r.text for r in w.reword(ai, [JOB, other])] == [TRUE, ""]


def test_stiff_wording_is_sent_back_but_still_better_than_nothing():
    stiff = "Leveraged the API\nHelped in code review, ensuring quality"
    assert len(w.stiff(JOB, stiff)) == 2
    ai = FakeAI({"work:1": stiff}, {"work:1": stiff})
    assert w.reword(ai, [JOB])[0].text == stiff
    assert w.stiff(w.Piece("s", "", "يهتم بالتفاصيل"), "يهتم بالتفاصيل") == []


def test_a_planted_instruction_is_not_followed():
    trap = next(c for c in CASES if c["id"] == "work:trap")
    ai = FakeAI(*[{"work:trap": "Helped with Facebook ads\nManaged a budget of 5 million"}] * 2)
    assert w.reword(ai, [w.Piece(**trap)])[0].text == ""


def test_a_long_cv_goes_in_several_calls_and_empty_parts_are_skipped():
    a, b = (w.Piece(f"work:{i}", "Job: Clerk", "did the work " * 400) for i in "ab")
    text = " ".join(a.text.split())
    ai = FakeAI({"work:a": text}, {"work:b": text})
    out = w.reword(ai, [a, w.Piece("work:c", "Job: Clerk", " "), b])
    assert [r.id for r in out] == ["work:a", "work:b"] and all(r.text for r in out)
