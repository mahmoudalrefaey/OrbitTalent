"""Every text field a client sends has a length bound, so no request can store or search
megabytes of text (the whole request is separately capped at 25 MB)."""

import pytest
from pydantic import ValidationError

from app.schemas.insights import SearchRequest
from app.schemas.jobs import MAX_ITEM_LEN, MAX_ITEMS, CriteriaIn
from app.schemas.pipeline import Condition

HUGE = "a" * 100_000


def test_criteria_lists_are_trimmed_and_capped():
    c = CriteriaIn(required_skills=[HUGE] + [f"skill {i}" for i in range(150)])
    assert len(c.required_skills) == MAX_ITEMS
    assert len(c.required_skills[0]) == MAX_ITEM_LEN


@pytest.mark.parametrize("field", ["weights", "ranking_weights"])
def test_weight_names_are_bounded(field):
    with pytest.raises(ValidationError, match="weight names"):
        CriteriaIn(**{field: {HUGE: 0.5}})
    assert CriteriaIn(**{field: {"required_skills": 0.5}})


@pytest.mark.parametrize("field", ["skills", "languages"])
def test_search_filter_items_are_bounded(field):
    with pytest.raises(ValidationError):
        SearchRequest(**{field: [HUGE]})
    assert SearchRequest(**{field: ["Python"]})


@pytest.mark.parametrize("op", ["in", "nin"])
def test_rule_list_values_are_bounded(op):
    with pytest.raises(ValidationError, match="at most 120 characters"):
        Condition(field="city", op=op, value=[HUGE])
    assert Condition(field="city", op=op, value=["Cairo", "Giza"]).value == ["Cairo", "Giza"]


def test_rule_single_value_is_trimmed():
    assert Condition(field="city", op="eq", value=HUGE).value == "a" * 120
