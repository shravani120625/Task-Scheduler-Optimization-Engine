def kpis(plan, tasks):
    """
    Computes key performance indicators (KPIs) for the schedule:
    - Number of successfully scheduled tasks.
    - On-time completion percentage (lateness = 0).
    - Total hours of lateness.
    - Resource utilization hours (total time spent by each resource on tasks).
    """
    if not plan:
        return {
            "tasks": 0,
            "on_time_pct": 0.0,
            "total_lateness_h": 0,
            "utilization_h": {}
        }

    T = {t["task_id"]: t for t in tasks}
    late_h = 0
    ontime_count = 0
    util = {}

    for p in plan:
        t_id = p["task_id"]
        if t_id not in T:
            continue
        
        t = T[t_id]
        lateness = max(0, p["end"] - t["ddl"])
        late_h += lateness
        if lateness == 0:
            ontime_count += 1
            
        r_id = p["res_id"]
        duration = p["end"] - p["start"]
        util[r_id] = util.get(r_id, 0) + duration

    on_time_pct = round(100 * ontime_count / len(plan), 1) if plan else 0.0

    return {
        "tasks": len(plan),
        "on_time_pct": on_time_pct,
        "total_lateness_h": late_h,
        "utilization_h": util
    }
