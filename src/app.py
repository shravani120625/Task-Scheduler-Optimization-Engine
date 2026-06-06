from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
import sqlite3
import json
import os
from src.greedy import load_tasks, load_resources, greedy_schedule
from src.cpsat_solver import solve_cpsat
from src.metrics import kpis
from ortools.sat.python import cp_model

app = FastAPI(
    title="Task Scheduler Optimization API",
    description="Backend service providing greedy heuristics and CP-SAT constraint programming engines for scheduling.",
    version="1.0.0"
)

# Enable CORS for local cross-origin development (Vite -> FastAPI)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Setup SQLite Database for logging runs
DB_PATH = "sched.db"
def get_db():
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn

# Initialize SQLite tables
with get_db() as conn:
    conn.execute("""
        CREATE TABLE IF NOT EXISTS runs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            engine TEXT,
            horizon INTEGER,
            objective TEXT,
            plan TEXT,
            kpis TEXT
        )
    """)
    conn.commit()

# API Models
class SolveReq(BaseModel):
    engine: str = Field(default="cpsat", description="Scheduling engine to use: 'greedy' or 'cpsat'")
    horizon: int = Field(default=72, description="Scheduling time horizon in hours")
    objective: str = Field(default="lateness", description="Optimization objective: 'lateness', 'makespan', or 'hybrid'")

class TaskInput(BaseModel):
    task_id: str
    duration_h: int
    deadline_h: int
    priority: int
    skill: str
    depends_on: str = ""

class ShiftCapacity(BaseModel):
    res_id: str
    shift_end_h: int

class WhatIfReq(BaseModel):
    engine: str = "cpsat"
    horizon: int = 72
    objective: str = "lateness"
    add_task: TaskInput | None = None
    change_capacity: ShiftCapacity | None = None

# Endpoints
@app.post("/solve")
def solve(req: SolveReq):
    try:
        tasks = load_tasks()
        resources = load_resources()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to load input CSV files: {str(e)}")

    if req.engine == "greedy":
        try:
            plan = greedy_schedule(tasks, resources, horizon=req.horizon)
            status_str = "FEASIBLE"
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Greedy scheduler failed: {str(e)}")
    else:
        status, plan = solve_cpsat(tasks, resources, horizon=req.horizon, objective=req.objective)
        status_names = {
            cp_model.OPTIMAL: "OPTIMAL",
            cp_model.FEASIBLE: "FEASIBLE",
            cp_model.INFEASIBLE: "INFEASIBLE",
            cp_model.MODEL_INVALID: "INVALID",
            cp_model.UNKNOWN: "UNKNOWN"
        }
        status_str = status_names.get(status, "UNKNOWN")
        if status_str in ("INFEASIBLE", "INVALID", "UNKNOWN") or not plan:
            raise HTTPException(status_code=400, detail=f"CP-SAT Solver could not find a feasible schedule (Status: {status_str})")

    summary = kpis(plan, tasks)
    
    # Save run to SQLite database
    try:
        with get_db() as conn:
            conn.execute(
                "INSERT INTO runs (engine, horizon, objective, plan, kpis) VALUES (?, ?, ?, ?, ?)",
                (req.engine, req.horizon, req.objective, json.dumps(plan), json.dumps(summary))
            )
            conn.commit()
    except Exception as e:
        # Don't block solve request if logging fails, but print it
        print(f"Database insertion failed: {e}")

    return {
        "status": status_str,
        "plan": plan,
        "kpis": summary
    }

@app.post("/whatif")
def whatif(req: WhatIfReq):
    try:
        tasks = load_tasks()
        resources = load_resources()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to load input CSV files: {str(e)}")

    # Apply temporary task updates
    if req.add_task:
        new_t = req.add_task
        deps = [d.strip() for d in new_t.depends_on.split("|") if d.strip()]
        tasks.append({
            "task_id": new_t.task_id.strip(),
            "dur": new_t.duration_h,
            "ddl": new_t.deadline_h,
            "prio": new_t.priority,
            "skill": new_t.skill.strip(),
            "deps": deps
        })

    # Apply capacity adjustments
    if req.change_capacity:
        cap = req.change_capacity
        modified = False
        for r in resources:
            if r["res_id"] == cap.res_id:
                r["end"] = cap.shift_end_h
                modified = True
                break
        if not modified:
            raise HTTPException(status_code=404, detail=f"Resource '{cap.res_id}' not found for capacity adjustment.")

    # Run Solver
    if req.engine == "greedy":
        try:
            plan = greedy_schedule(tasks, resources, horizon=req.horizon)
            status_str = "FEASIBLE"
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"What-If execution failed under Greedy heuristic: {str(e)}")
    else:
        status, plan = solve_cpsat(tasks, resources, horizon=req.horizon, objective=req.objective)
        status_names = {
            cp_model.OPTIMAL: "OPTIMAL",
            cp_model.FEASIBLE: "FEASIBLE",
            cp_model.INFEASIBLE: "INFEASIBLE",
            cp_model.MODEL_INVALID: "INVALID",
            cp_model.UNKNOWN: "UNKNOWN"
        }
        status_str = status_names.get(status, "UNKNOWN")
        if status_str in ("INFEASIBLE", "INVALID", "UNKNOWN") or not plan:
            raise HTTPException(status_code=400, detail=f"What-If CP-SAT Solver could not find a feasible schedule (Status: {status_str})")

    summary = kpis(plan, tasks)
    return {
        "status": status_str,
        "plan": plan,
        "kpis": summary
    }

@app.get("/runs")
def get_runs():
    try:
        with get_db() as conn:
            cursor = conn.execute("SELECT * FROM runs ORDER BY timestamp DESC LIMIT 50")
            rows = cursor.fetchall()
            history = []
            for r in rows:
                history.append({
                    "id": r["id"],
                    "timestamp": r["timestamp"],
                    "engine": r["engine"],
                    "horizon": r["horizon"],
                    "objective": r["objective"],
                    "plan": json.loads(r["plan"]),
                    "kpis": json.loads(r["kpis"])
                })
            return history
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Database query failed: {str(e)}")

@app.post("/clear_runs")
def clear_runs():
    try:
        with get_db() as conn:
            conn.execute("DELETE FROM runs")
            conn.commit()
        return {"detail": "Run history cleared successfully."}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Database clearing failed: {str(e)}")

# Mount static files of the React build if they exist
# Place this at the end so it doesn't mask API paths
dist_path = "frontend/dist"
if os.path.exists(dist_path):
    app.mount("/", StaticFiles(directory=dist_path, html=True), name="static")
else:
    @app.get("/")
    def root():
        return {
            "message": "FastAPI is running. Build the React frontend inside 'frontend/' to serve the Gantt UI here.",
            "solve_url": "/solve",
            "whatif_url": "/whatif",
            "runs_url": "/runs"
        }
