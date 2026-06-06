import argparse
import sys
import uvicorn
import csv
import os
from src.greedy import load_tasks, load_resources, greedy_schedule
from src.cpsat_solver import solve_cpsat
from src.metrics import kpis
from ortools.sat.python import cp_model

def run_cli(engine, horizon, objective):
    print("=" * 60)
    print("          TASK SCHEDULER OPTIMIZATION SYSTEM          ")
    print("=" * 60)
    print(f"Engine Selected: {engine.upper()}")
    print(f"Time Horizon:    {horizon} hours")
    print(f"Objective:       {objective.upper()}")
    print("-" * 60)

    try:
        tasks = load_tasks("data/tasks.csv")
        resources = load_resources("data/resources.csv")
    except FileNotFoundError as e:
        print(f"Error: Missing input file. Make sure data/tasks.csv and data/resources.csv exist.\nDetails: {e}")
        sys.exit(1)
    except Exception as e:
        print(f"Error loading CSV files: {e}")
        sys.exit(1)

    print(f"Loaded {len(tasks)} tasks and {len(resources)} resources.")
    
    # Run the selected engine
    plan = []
    status_str = "SUCCESS"
    if engine == "greedy":
        try:
            plan = greedy_schedule(tasks, resources, horizon=horizon)
        except Exception as e:
            print(f"\n[Error] Greedy scheduler failed: {e}")
            sys.exit(1)
    else:
        status, plan = solve_cpsat(tasks, resources, horizon=horizon, objective=objective)
        status_names = {
            cp_model.OPTIMAL: "OPTIMAL (Proven Best)",
            cp_model.FEASIBLE: "FEASIBLE (Valid Schedule Found)",
            cp_model.INFEASIBLE: "INFEASIBLE (Constraints cannot be met)",
            cp_model.MODEL_INVALID: "INVALID (Incorrect formulation)",
            cp_model.UNKNOWN: "UNKNOWN (No solution found in time limit)"
        }
        status_str = status_names.get(status, "UNKNOWN")
        print(f"Solver Status:   {status_str}")
        if status_str.startswith("INFEASIBLE") or not plan:
            print("\n[Error] Solver could not find a feasible schedule. Try increasing horizon or relaxing deadlines.")
            sys.exit(1)

    # Compute metrics
    summary = kpis(plan, tasks)

    # Show results in terminal
    print("\n" + "=" * 60)
    print("                    OPTIMIZED SCHEDULE                    ")
    print("=" * 60)
    print(f"{'Task ID':<10} | {'Resource':<10} | {'Start (h)':<10} | {'End (h)':<10} | {'Lateness (h)':<12}")
    print("-" * 60)
    
    T = {t["task_id"]: t for t in tasks}
    for p in plan:
        t = T[p["task_id"]]
        lateness = max(0, p["end"] - t["ddl"])
        print(f"{p['task_id']:<10} | {p['res_id']:<10} | {p['start']:<10} | {p['end']:<10} | {lateness:<12}")
        
    print("-" * 60)
    print(f"Total Tasks:          {summary['tasks']}")
    print(f"On-Time Completion:   {summary['on_time_pct']}%")
    print(f"Total Lateness:       {summary['total_lateness_h']} hours")
    print("Resource Utilization:")
    for r_id, hours in summary['utilization_h'].items():
        print(f"  - {r_id}: {hours} hours")
    print("=" * 60)

    # Save outputs
    os.makedirs("outputs/reports", exist_ok=True)
    report_txt_path = "outputs/reports/schedule_report.txt"
    report_csv_path = "outputs/reports/schedule_report.csv"

    # Save CSV Report
    try:
        with open(report_csv_path, mode="w", newline="", encoding="utf-8") as csv_f:
            writer = csv.writer(csv_f)
            writer.writerow(["task_id", "resource_id", "start_hour", "end_hour", "lateness_hours"])
            for p in plan:
                t = T[p["task_id"]]
                lateness = max(0, p["end"] - t["ddl"])
                writer.writerow([p["task_id"], p["res_id"], p["start"], p["end"], lateness])
        print(f"\n[Output] CSV schedule report saved to: {report_csv_path}")
    except Exception as e:
        print(f"Error saving CSV report: {e}")

    # Save Text Report
    try:
        with open(report_txt_path, mode="w", encoding="utf-8") as txt_f:
            txt_f.write("=" * 60 + "\n")
            txt_f.write("          TASK SCHEDULER OPTIMIZATION REPORT          \n")
            txt_f.write("=" * 60 + "\n")
            txt_f.write(f"Engine:     {engine.upper()}\n")
            txt_f.write(f"Horizon:    {horizon} hours\n")
            txt_f.write(f"Objective:  {objective.upper()}\n")
            txt_f.write(f"Status:     {status_str}\n")
            txt_f.write("-" * 60 + "\n")
            txt_f.write(f"On-Time Completion: {summary['on_time_pct']}%\n")
            txt_f.write(f"Total Lateness:     {summary['total_lateness_h']} hours\n")
            txt_f.write("Resource Utilization:\n")
            for r_id, hours in summary['utilization_h'].items():
                txt_f.write(f"  - {r_id}: {hours} hours\n")
            txt_f.write("-" * 60 + "\n")
            txt_f.write(f"{'Task ID':<10} | {'Resource':<10} | {'Start (h)':<10} | {'End (h)':<10} | {'Lateness (h)':<12}\n")
            txt_f.write("-" * 60 + "\n")
            for p in plan:
                t = T[p["task_id"]]
                lateness = max(0, p["end"] - t["ddl"])
                txt_f.write(f"{p['task_id']:<10} | {p['res_id']:<10} | {p['start']:<10} | {p['end']:<10} | {lateness:<12}\n")
            txt_f.write("=" * 60 + "\n")
        print(f"[Output] Text schedule report saved to: {report_txt_path}")
    except Exception as e:
        print(f"Error saving text report: {e}")

def main():
    parser = argparse.ArgumentParser(description="Task Scheduler Optimization CLI")
    parser.add_argument("--engine", choices=["greedy", "cpsat"], default="cpsat", help="Scheduling engine (default: cpsat)")
    parser.add_argument("--horizon", type=int, default=72, help="Time horizon in hours (default: 72)")
    parser.add_argument("--objective", choices=["lateness", "makespan", "hybrid"], default="lateness", help="Optimization objective (default: lateness)")
    parser.add_argument("--server", action="store_true", help="Start the FastAPI backend server")
    parser.add_argument("--port", type=int, default=8000, help="Backend server port (default: 8000)")
    parser.add_argument("--host", default="127.0.0.1", help="Backend server host (default: 127.0.0.1)")

    args = parser.parse_args()

    if args.server:
        print(f"Starting FastAPI Web Server at http://{args.host}:{args.port}")
        uvicorn.run("src.app:app", host=args.host, port=args.port, reload=True)
    else:
        run_cli(args.engine, args.horizon, args.objective)

if __name__ == "__main__":
    main()
