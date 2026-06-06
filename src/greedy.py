import csv
from collections import defaultdict, deque

def load_tasks(path="data/tasks.csv"):
    tasks = []
    with open(path, mode="r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            dep = [d.strip() for d in (row.get("depends_on") or "").split("|") if d.strip()]
            tasks.append({
                "task_id": row["task_id"].strip(),
                "dur": int(row["duration_h"]),
                "ddl": int(row["deadline_h"]),
                "prio": int(row["priority"]),
                "skill": row["skill"].strip(),
                "deps": dep
            })
    return tasks

def load_resources(path="data/resources.csv"):
    res = []
    with open(path, mode="r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            res.append({
                "res_id": row["res_id"].strip(),
                "skills": set(s.strip() for s in (row.get("skills") or "").split("|") if s.strip()),
                "start": int(row["shift_start_h"]),
                "end": int(row["shift_end_h"]),
                "max_per_day": int(row["max_hours_per_day"])
            })
    return res

def greedy_schedule(tasks, resources, horizon=72):
    """
    Schedules tasks using a greedy approach:
    1. Sort tasks topologically based on dependencies.
    2. Tie-break topological sort using higher priority first, then earlier deadline.
    3. Place each task on the compatible resource that minimizes lateness & priority penalty.
    """
    # Build topological order
    indeg = defaultdict(int)
    children = defaultdict(list)
    
    # Track task existence to detect invalid dependencies
    all_task_ids = {t["task_id"] for t in tasks}
    
    for t in tasks:
        t_id = t["task_id"]
        for d in t["deps"]:
            if d in all_task_ids:
                indeg[t_id] += 1
                children[d].append(t_id)
            else:
                # Ignore dependencies that don't exist
                pass

    # Initial queue: nodes with 0 in-degree
    Q = deque([t["task_id"] for t in tasks if indeg[t["task_id"]] == 0])
    lookup = {t["task_id"]: t for t in tasks}
    topo = []
    
    while Q:
        # Tie-break queue: highest priority (descending), then earliest deadline (ascending)
        sorted_q = sorted(list(Q), key=lambda x: (-lookup[x]["prio"], lookup[x]["ddl"]))
        u = sorted_q[0]
        Q.remove(u)
        topo.append(u)
        for v in children[u]:
            indeg[v] -= 1
            if indeg[v] == 0:
                Q.append(v)
                
    if len(topo) < len(tasks):
        # Handle cycles by appending remaining tasks (fallback)
        scheduled_set = set(topo)
        for t in tasks:
            if t["task_id"] not in scheduled_set:
                topo.append(t["task_id"])

    # Resource state track: current free time cursor 't' and day number 'day'
    # Initially starts at the shift start hour of day 0
    res_state = {r["res_id"]: {"t": r["start"], "day": 0} for r in resources}
    plan = []
    earliest_end = {}

    for tid in topo:
        t = lookup[tid]
        # Wait until all dependencies are completed
        dep_end = max([earliest_end[d] for d in t["deps"] if d in earliest_end] or [0])
        
        best = None
        best_new_state = None
        
        for r in resources:
            r_id = r["res_id"]
            if t["skill"] not in r["skills"]:
                continue
                
            state = res_state[r_id]
            curr_t = state["t"]
            curr_day = state["day"]
            
            # Start is the maximum of:
            # - Resource's current time cursor
            # - Dependencies completion time
            # - Resource shift start for the current day
            cur = max(curr_t, dep_end, r["start"] + curr_day * 24)
            temp_day = curr_day
            
            # Shift task start and resource day forward if the task exceeds the shift end time
            while cur + t["dur"] > r["end"] + temp_day * 24:
                temp_day += 1
                cur = r["start"] + temp_day * 24
                if cur > horizon:
                    break
            
            if cur + t["dur"] <= horizon:
                lateness = max(0, (cur + t["dur"]) - t["ddl"])
                # Lateness penalized heavily, priority rewarded (represented as a negative cost)
                score = (lateness * 100) - (t["prio"] * 10)
                cand = (score, cur, r_id)
                if best is None or cand < best:
                    best = cand
                    best_new_state = {"t": cur + t["dur"], "day": temp_day}
                    
        if best is None:
            # Fallback: place it at the end of horizon or flag it as unfeasible
            # For greedy, we raise an error to let the solver catch constraint limits
            raise RuntimeError(f"No feasible slot in greedy baseline for task '{tid}' within horizon {horizon}")
            
        _, st, rid = best
        plan.append({
            "task_id": tid,
            "res_id": rid,
            "start": st,
            "end": st + t["dur"]
        })
        res_state[rid] = best_new_state
        earliest_end[tid] = st + t["dur"]

    return plan
