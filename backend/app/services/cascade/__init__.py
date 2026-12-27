"""The scoring cascade, shared by HR screening and the candidate CV coach.

T0 keyword gate -> T1 hybrid similarity -> T2 quick LLM score -> T3 deep LLM evaluation.
Each tier is cheaper than the next and stops weak matches early. These modules hold no
database or HTTP code: callers pass inputs in and store results their own way.
"""
