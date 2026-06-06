import pytest
from src.greedy import load_tasks, load_resources, greedy_schedule
from src.cpsat_solver import solve_cpsat
from ortools.sat.python import cp_model

def assert_feasible(plan, tasks, resources):
    """
    Asserts that the plan is feasible by checking:
    1. Dependencies: For every dependency of a task, the dependency task completed before this task starts.
    2. Skill Matching: The resource assigned to a task has the required skill.
    3. Shift Windows: The task start and end times fall strictly within the resource's working shift window on a single day.
    """
    T = {t["task_id"]: t for t in tasks}
    R = {r["res_id"]: r for r in resources}
    P = {p["task_id"]: p for p in plan}

    # Ensure all tasks are scheduled
    assert len(plan) == len(tasks), f"Expected {len(tasks)} tasks scheduled, got {len(plan)}"

    # 1. Check dependencies
    for t in tasks:
        tid = t["task_id"]
        for dep in t["deps"]:
            if dep in P:
                assert P[tid]["start"] >= P[dep]["end"], \
                    f"Dependency violation: Task {tid} starts at {P[tid]['start']} before dependency {dep} ends at {P[dep]['end']}."

    # 2. Check skills and 3. Shift windows
    for p in plan:
        tid = p["task_id"]
        rid = p["res_id"]
        start = p["start"]
        end = p["end"]
        
        task = T[tid]
        res = R[rid]

        # Skill matching check
        assert task["skill"] in res["skills"], \
            f"Skill mismatch: Task {tid} requires {task['skill']} but Resource {rid} only has {res['skills']}."

        # Shift window check: task must lie entirely within the resource shift window on some day k
        k_s = start // 24
        k_e = (end - 1) // 24 if (end - start) > 0 else k_s
        
        # Must be on the same calendar day
        assert k_s == k_e, \
            f"Task {tid} crosses day boundary: starts on day {k_s} and ends on day {k_e}."
            
        # Start and End times must fit within the resource shifts on day k_s
        expected_shift_start = res["start"] + 24 * k_s
        expected_shift_end = res["end"] + 24 * k_s
        
        assert start >= expected_shift_start, \
            f"Shift violation: Task {tid} starts at {start} on day {k_s}, but shift starts at {expected_shift_start}."
            
        assert end <= expected_shift_end, \
            f"Shift violation: Task {tid} ends at {end} on day {k_s}, but shift ends at {expected_shift_end}."

def test_greedy_feasible():
    tasks = load_tasks("data/tasks.csv")
    resources = load_resources("data/resources.csv")
    plan = greedy_schedule(tasks, resources, horizon=72)
    assert_feasible(plan, tasks, resources)

def test_cpsat_feasible():
    tasks = load_tasks("data/tasks.csv")
    resources = load_resources("data/resources.csv")
    status, plan = solve_cpsat(tasks, resources, horizon=72)
    assert status in (cp_model.OPTIMAL, cp_model.FEASIBLE), "CP-SAT solver could not find a feasible schedule"
    assert_feasible(plan, tasks, resources)
