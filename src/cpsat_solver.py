from ortools.sat.python import cp_model
import csv
from src.greedy import load_tasks, load_resources

def solve_cpsat(tasks, resources, horizon=72, objective="lateness", time_limit_sec=10.0):
    """
    Formulates and solves the scheduling problem using OR-Tools CP-SAT:
    - Interval variables for task start, duration, and end times.
    - Resource assignment (binary selection) matching task skill requirements.
    - No-overlap constraint per resource using optional interval variables.
    - Precedence constraints where a task cannot start before dependencies finish.
    - Working shift window boundaries per resource mapped across days.
    - Objectives: minimize lateness (weighted by priority), makespan, or hybrid.
    """
    m = cp_model.CpModel()
    H = horizon

    # Indices and lookups
    T = {t["task_id"]: t for t in tasks}
    R = {r["res_id"]: r for r in resources}
    skills = {rid: R[rid]["skills"] for rid in R}

    # Decision variables
    # Start and End times
    start = {tid: m.NewIntVar(0, H, f"start_{tid}") for tid in T}
    end = {tid: m.NewIntVar(0, H, f"end_{tid}") for tid in T}
    dur = {tid: T[tid]["dur"] for tid in T}
    
    # Task intervals
    itv = {tid: m.NewIntervalVar(start[tid], dur[tid], end[tid], f"itv_{tid}") for tid in T}

    # Resource assignment variable: x[(tid, rid)] = 1 if task tid is assigned to resource rid
    x = {}
    for tid in T:
        task_skill = T[tid]["skill"]
        for rid in R:
            if task_skill in skills[rid]:
                x[(tid, rid)] = m.NewBoolVar(f"x_{tid}_{rid}")

    # Constraint: Each task is assigned to exactly one compatible resource
    for tid in T:
        compatible_res_vars = [x[(tid, rid)] for rid in R if (tid, rid) in x]
        if not compatible_res_vars:
            # No resource has the required skill
            return cp_model.INFEASIBLE, []
        m.Add(sum(compatible_res_vars) == 1)

    # Constraint: No overlap per resource using optional interval variables
    for rid in R:
        resource_intervals = []
        for tid in T:
            if (tid, rid) in x:
                # Optional interval that is active ONLY IF the task is assigned to this resource
                opt_itv = m.NewOptionalIntervalVar(
                    start[tid], 
                    dur[tid], 
                    end[tid], 
                    x[(tid, rid)], 
                    f"opt_itv_{tid}_{rid}"
                )
                resource_intervals.append(opt_itv)
        m.AddNoOverlap(resource_intervals)

    # Constraint: Precedence constraints (T_a must end before T_b starts)
    for tid in T:
        for dep in T[tid]["deps"]:
            if dep in T:
                m.Add(start[tid] >= end[dep])

    # Constraint: Shift window logic per day
    # Task start and end times must fit inside the working hours of the assigned resource
    for (tid, rid), assigned_var in x.items():
        st = start[tid]
        et = end[tid]
        shift_s = R[rid]["start"]
        shift_e = R[rid]["end"]
        
        # We model days using integer day offset k.
        # Max possible days in horizon is H // 24
        max_days = max(1, H // 24 + 1)
        k = m.NewIntVar(0, max_days, f"day_offset_{tid}_{rid}")
        
        # Enforce: st >= shift_start + 24*k AND et <= shift_end + 24*k
        # This is enforced ONLY IF this resource is assigned to the task.
        m.Add(st >= shift_s + 24 * k).OnlyEnforceIf(assigned_var)
        m.Add(et <= shift_e + 24 * k).OnlyEnforceIf(assigned_var)

    # Lateness tracking variable per task: lateness = max(0, end - deadline)
    laten = {}
    for tid in T:
        ddl = T[tid]["ddl"]
        laten[tid] = m.NewIntVar(0, H, f"laten_{tid}")
        m.Add(laten[tid] >= end[tid] - ddl)
        m.Add(laten[tid] >= 0)

    # Objectives Formulation
    if objective == "lateness":
        # Minimize total priority-weighted lateness
        # Priority 5 (highest) -> weight 50, Priority 1 (lowest) -> weight 10
        m.Minimize(sum((T[tid]["prio"] * 10) * laten[tid] for tid in T))
        
    elif objective == "makespan":
        # Minimize the makespan (maximum end time of all tasks)
        Cmax = m.NewIntVar(0, H, "makespan_Cmax")
        m.AddMaxEquality(Cmax, [end[tid] for tid in T])
        m.Minimize(Cmax)
        
    else:  # Hybrid: combination of lateness and makespan
        Cmax = m.NewIntVar(0, H, "makespan_Cmax")
        m.AddMaxEquality(Cmax, [end[tid] for tid in T])
        # Minimize total lateness + weight * makespan
        m.Minimize(sum(laten[tid] for tid in T) + Cmax)

    # Configure solver parameters
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = time_limit_sec
    solver.parameters.num_search_workers = 4  # optimized for container/local multi-threading

    status = solver.Solve(m)
    
    plan = []
    if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        for tid in T:
            # Identify the assigned resource
            assigned_rid = None
            for rid in R:
                if (tid, rid) in x and solver.Value(x[(tid, rid)]) == 1:
                    assigned_rid = rid
                    break
            plan.append({
                "task_id": tid,
                "res_id": assigned_rid,
                "start": solver.Value(start[tid]),
                "end": solver.Value(end[tid])
            })
            
    return status, plan
