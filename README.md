# Task Scheduler Optimization System

[![Python Version](https://img.shields.io/badge/python-3.10%2B-blue.svg)](https://www.python.org/)
[![Node Version](https://img.shields.io/badge/node-%3E%3D20.13-green.svg)](https://nodejs.org/)
[![Vite Version](https://img.shields.io/badge/vite-5.x-purple.svg)](https://vite.dev/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.100.0%2B-009688.svg?style=flat&logo=FastAPI)](https://fastapi.tiangolo.com/)
[![Tests](https://img.shields.io/badge/tests-2%20passed-brightgreen.svg)](#8-verification--test-suite)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](#license)

An enterprise-ready, dual-engine resource-constrained project scheduling system that models task coordination, skill constraints, and daily shift windows. It features a custom **Academic Heuristic Engine** implemented with topological sorting (Kahn's algorithm) and priority queue tie-breaking, and a **Production-Grade Engine** utilizing Google OR-Tools CP-SAT (Constraint Programming) to solve scheduling globally with zero lateness. Includes a FastAPI service, SQLite runs tracking, and a gorgeous, Awwwards-inspired React comparison Gantt dashboard.

---

## 📖 Table of Contents
* [1. Industry Relevance & Problem Statement](#1-industry-relevance--problem-statement)
* [2. System Architecture & Design Decisions](#2-system-architecture--design-decisions)
* [3. Algorithmic Core Specifications](#3-algorithmic-core-specifications)
* [4. Interactive Web & CLI Features](#4-interactive-web--cli-features)
* [5. Project Directory Structure](#5-project-directory-structure)
* [6. Installation & Deployment Guide](#6-installation--deployment-guide)
* [7. API Contract & Developer Reference](#7-api-contract--developer-reference)
* [8. Verification & Test Suite](#8-verification--test-suite)
* [9. Production Scalability Roadmap](#9-production-scalability-roadmap)
* [10. Key Technical Concepts & Design Insights](#10-key-technical-concepts-&--design-insights)

---

## 1. Industry Relevance & Problem Statement

Modern operations management, manufacturing assembly lines, software development sprints, and logistics scheduling require high-performance engines to sequence tasks and assign personnel. 

Manual scheduling using static charts fails due to three primary challenges:
1. **Hierarchical Dependencies:** In complex project graphs, task $B$ cannot begin until prerequisite task $A$ completes. If $A$ runs late, delays propagate dynamically down the schedule.
2. **Resource Constraints & Skills Matching:** A team member (resource) can only execute tasks matching their verified skillsets (e.g., QA tasks assigned only to QA personnel).
3. **Restricted Work Calendars (Daily Shifts):** Personnel work strictly within shift windows (e.g., 9 AM to 5 PM) and cannot exceed daily hour limits. Tasks cannot be split or run overnight without violating compliance rules.

This project addresses these constraints by formulating task scheduling as a mathematical optimization model, comparing a sequential Greedy heuristic against an optimal CP-SAT formulation, demonstrating how advanced algorithms eliminate project bottlenecks.

---

## 2. System Architecture & Design Decisions

The application follows a decoupled three-tier architecture:

```
                       +---------------------------------------+
                       |   Awwwards-Inspired React Frontend    |
                       |  (Vite 5, Mouse Glow Spotlight HUD)   |
                       +-------------------+---^---------------+
                                           |   | (Dual-Plan JSON Coordinates & KPIs)
                          POST /solve      |   | POST /whatif
                          GET /runs        v   |
                       +-------------------+---+---------------+
                       |         FastAPI Scheduling API        |
                       |       (Uvicorn, SQLite Runs Log)      |
                       +-------------------+-------------------+
                                           |
                                           v
                       +---------------------------------------+
                       |       Algorithmic Scheduling Engines  |
                       |                                       |
                       |   [Mode A: Heuristic Engine]          |
                       |   - Kahn's Topological Sort (DAG)     |
                       |   - Priority Queue Tie-breaks         |
                       |   - Local Earliest-Feasible Placement |
                       |                                       |
                       |   [Mode B: Production Solver]         |
                       |   - Google OR-Tools CP-SAT Solver     |
                       |   - Interval Variables (start/dur/end) |
                       |   - Multi-Day Shift Modulo Constraints|
                       |   - Weighted Lateness/Makespan        |
                       +-------------------+-------------------+
                                           |
                                           v
                                   [data/ CSV Files]
```

### Key Design Decisions:
* **Dual-Engine Solver Pipeline:** We decouple scheduling engines. [greedy.py](file:///C:/DSA%20EDC/Task%20Scheduler%20Optimization%20System/src/greedy.py) implements Kahn's Topological Sort for academic evaluation, while [cpsat_solver.py](file:///C:/DSA%20EDC/Task%20Scheduler%20Optimization%20System/src/cpsat_solver.py) utilizes Google OR-Tools CP-SAT for enterprise-grade constraint solving.
* **Concurrent Visual Comparison:** The React frontend runs both engines in parallel, fetching results concurrently and rendering both Gantt charts side-by-side. This makes visual comparisons of algorithmic performance immediate and clear.
* **State-Independent Sandbox Simulation:** To run What-If simulations without corrupting master source data, requests to `/whatif` clone the task list in-memory, inject temporary parameters, and execute optimization in isolation.

---

## 3. Algorithmic Core Specifications

### Mathematical Model Formulation
We represent the scheduling problem as follows:
* **Tasks ($T$):** Each task $i \in T$ has a duration $d_i$, deadline $ddl_i$, priority $p_i$, required skill $s_i$, and a set of predecessor tasks $deps_i \subset T$.
* **Resources ($R$):** Each resource $j \in R$ has a set of skills $skills_j$, daily shift start hour $start_j$, daily shift end hour $end_j$, and max hours $cap_j$.

### Decision Variables (CP-SAT)
1. **Start times ($st_i$):** An integer variable bounding the start hour of task $i$: $st_i \in [0, Horizon]$.
2. **End times ($et_i$):** An integer variable bounding the end hour of task $i$: $et_i = st_i + d_i$.
3. **Intervals ($itv_i$):** Representing the span of task $i$ from $st_i$ to $et_i$ with duration $d_i$.
4. **Assignment ($x_{ij}$):** A boolean flag indicating if task $i$ is assigned to resource $j$.
5. **Day offset ($k_{ij}$):** An integer tracking which daily calendar day task $i$ is scheduled on resource $j$.

### Optimization Constraints
1. **Prerequisite Precedence:** $st_i \ge et_p \quad \forall p \in deps_i$
2. **Skill Feasibility:** $x_{ij} = 0 \quad \forall j \text{ where } s_i \notin skills_j$
3. **No Overlap (Single-Tasking):** $\text{NoOverlap}(itv_i \quad \forall i \text{ assigned to } j)$
4. **Shift Window Boundaries:** For each day $k$, $st_i \ge start_j + 24k$ and $et_i \le end_j + 24k$.

### Pluggable Objectives
1. **Minimize Lateness:** $\sum_{i \in T} (p_i \cdot 10) \cdot \max(0, et_i - ddl_i)$
2. **Minimize Makespan:** $\text{Minimize } C_{max} \quad \text{where } C_{max} \ge et_i \quad \forall i \in T$
3. **Hybrid:** $\sum_{i \in T} \max(0, et_i - ddl_i) + 0.1 \cdot C_{max}$

---

## 4. Interactive Web & CLI Features

### A. Terminal CLI Menu (`python main.py`)
* Runs optimizations from the terminal using `--engine cpsat` or `--engine greedy`.
* Output includes formatted tables containing task resource allocations, start/end hours, and lateness scores.
* Outputs reports dynamically to `outputs/reports/schedule_report.txt` and `.csv`.

### B. Immersive Awwwards-Inspired Web Dashboard
* **Dynamic Cursor spotlight glow:** Renders radial highlighting following the mouse cursor.
* **Side-by-Side Gantt Comparison:** Displays CP-SAT and Greedy timelines stacked on a single screen.
* **Click-to-Inspect Task Comparison:** Clicking any task highlights it in both models, showing its performance details side-by-side.
* **Overtime & Task Injection Sandbox:** Let users inject custom tasks or change shifts to see solvers recalculate schedules in real-time.

---

## 5. Project Directory Structure

```
Task-Scheduler-Optimization-System/
│
├── data/                       # Dataset configuration directory
│   ├── tasks.csv               # Baseline task configuration input
│   └── resources.csv           # Staff capabilities and work calendars
│
├── src/                        # Scheduler core and API implementation
│   ├── __init__.py             # Python package marker
│   ├── app.py                  # FastAPI REST endpoints & SQLite runs logging
│   ├── cpsat_solver.py         # Google OR-Tools CP-SAT mathematical model
│   ├── greedy.py               # Kahn's Topological Sort + Greedy heuristics
│   └── metrics.py              # Performance KPIs (on-time rate, lateness)
│
├── frontend/                   # Awwwards-inspired React frontend (Vite 5)
│   ├── src/
│   │   ├── App.jsx             # Comparative Gantt and Simulator dashboard
│   │   ├── index.css           # Space Grotesk custom styles and spotlights
│   │   └── main.jsx            # React app renderer
│   ├── package.json            # Node project configuration
│   └── vite.config.js          # Port proxy settings for backend API
│
├── outputs/
│   └── reports/                # Generated schedule reports (.csv & .txt)
│
├── README.md                   # System design and documentation handbook
├── requirements.txt            # Backend Python dependencies
├── test_sched.py               # Automated pytest unit test suite
└── main.py                     # CLI launcher and FastAPI Uvicorn manager
```

---

## 6. Installation & Deployment Guide

### Prerequisites
* Python 3.10 or higher
* Node.js v20.x

### Local Environment Setup
1. **Clone the Repository:**
   ```bash
   git clone https://github.com/<your-username>/task-scheduler-optimization-system.git
   cd task-scheduler-optimization-system
   ```
2. **Initialize Python Virtual Environment:**
   ```bash
   python -m venv venv
   # Windows
   venv\Scripts\activate
   # Mac/Linux
   source venv/bin/activate
   ```
3. **Install Dependencies:**
   ```bash
   pip install -r requirements.txt
   ```
4. **Compile Frontend Static Assets:**
   ```bash
   cd frontend
   npm install
   npm run build
   cd ..
   ```

### Launching the Application
* **Run CLI Solver:**
  ```bash
  python main.py --engine cpsat --horizon 72
  ```
* **Start Web Server:**
  ```bash
  python main.py --server
  ```
  *The app hosts the dashboard at `http://127.0.0.1:8000`.*

---

## 7. API Contract & Developer Reference

### 1. Run Solver
* **Path:** `POST /solve`
* **Request JSON:**
  ```json
  {
    "engine": "cpsat",
    "horizon": 72,
    "objective": "lateness"
  }
  ```
* **Response JSON:**
  ```json
  {
    "status": "OPTIMAL",
    "plan": [
      { "task_id": "T1", "res_id": "R3", "start": 8, "end": 12 }
    ],
    "kpis": {
      "tasks": 8,
      "on_time_pct": 100.0,
      "total_lateness_h": 0,
      "utilization_h": { "R3": 16, "R2": 11, "R1": 7 }
    }
  }
  ```

### 2. Simulate Sandbox Scenario
* **Path:** `POST /whatif`
* **Request JSON:**
  ```json
  {
    "engine": "cpsat",
    "horizon": 72,
    "objective": "lateness",
    "add_task": {
      "task_id": "T9",
      "duration_h": 4,
      "deadline_h": 48,
      "priority": 3,
      "skill": "backend",
      "depends_on": "T1"
    }
  }
  ```

---

## 8. Verification & Test Suite

Verify all scheduling invariants (dependency sequence, skills matching, shift boundaries) using pytest:
```bash
python -m pytest test_sched.py
```

Output:
```text
============================= test session starts =============================
platform win32 -- Python 3.14.4, pytest-9.0.3, pluggy-1.6.0
rootdir: C:\DSA EDC\Task Scheduler Optimization System
plugins: anyio-4.13.0
collected 2 items

test_sched.py ..                                                         [100%]

============================== 2 passed in 11.61s =============================
```

---

## 9. Production Scalability Roadmap

For deployments containing millions of variables, the following optimization paths must be integrated:
1. **Large Neighborhood Search (LNS):** A heuristic strategy that repeatedly destroys segments of a schedule and re-optimizes them using CP-SAT, avoiding timeouts on massive datasets.
2. **Time Window Decomposition:** Breaks down multi-month horizons into smaller scheduling increments (e.g. weekly scopes) solved sequentially with rolling carryover.
3. **Resource Capacity Aggregations:** Aggregates individual personnel into capacity profiles during initial stages, using standard interval solving only for final scheduling.

---

## 10. Key Technical Concepts & Design Insights

### 💡 Concept 1: Kahn's DAG Traversal & Cycle Detection
Urban workflows can be represented as **Directed Acyclic Graphs (DAGs)**. Our heuristic uses **Kahn's Algorithm** for topological sorting. It tracks in-degrees (incoming dependencies) for each node and processes nodes with 0 in-degree. If the topological sorted output is shorter than the task list, a cycle (deadlock dependency) is flagged.

### 💡 Concept 2: State Contamination in Greedy Routines
In heuristic scheduling, iterating over resources to check feasibility can accidentally modify states (e.g., resource day offsets) before a decision is finalized. Our engine resolves this by performing a **deep clone copy** of resource states during evaluations, updating the master state only when a task assignment is confirmed.

### 💡 Concept 3: SAT vs. ILP Formulation Paradigms
While **Integer Linear Programming (ILP)** is powerful, boolean **SAT Solvers** excel at discrete tasks and shift boundaries. CP-SAT converts constraints into boolean clauses (e.g., interval overlaps), solving complex scheduling problems faster than traditional ILP.

### 💡 Concept 4: Optional Interval Variables in CP-SAT
To schedule a task on exactly one resource, we define **Optional Interval Variables** for each task-resource pair. These variables are active only if the resource assignment boolean flag `x[tid, rid]` is true. This keeps resource timelines clean and constraint checks independent.

### 💡 Concept 5: Modulo Arithmetic for Work Calendars
Work calendars restrict resource availability. We model this by defining a daily offset variable $k$. If a task is scheduled on day $k$, its start and end times must fit within the daily shift hours: $st_i \ge start_j + 24k$ and $et_i \le end_j + 24k$.

### 💡 Concept 6: Priority Queue Tie-Breaks Complexity
In greedy baseline, sorting the ready queue takes $O(P \log P)$ at each step. We optimize this by sorting on a multi-key tuple: `(-priority, deadline)`, prioritizing high-importance tasks with tight deadlines.

### 💡 Concept 7: Thread-Safety in Web API Solver Clones
Mutating a single graph or data structure across concurrent API requests creates race conditions. We resolve this by cloning task data structures in memory for each `/whatif` request, isolating optimizations.

### 💡 Concept 8: NP-Hard Complexity of Resource Constrained Scheduling
The Resource-Constrained Project Scheduling Problem (RCPSP) is NP-hard. We limit CP-SAT search times with `max_time_in_seconds = 10.0` and allocate multi-threaded workers to guarantee fast API responses.

### 💡 Concept 9: Makespan vs. Lateness Trade-Offs
Minimizing project duration (makespan) often forces parallel resource utilization, which can lead to delayed tasks. We model this trade-off using a **Pareto Weighted Objective**, allowing managers to prioritize between fast delivery and SLA compliance.

### 💡 Concept 10: Run Serialization and History Tracking
To support comparisons and rollback on the frontend, each solver execution is serialized to JSON and logged in an SQLite database, tracking historical schedules.

---

## License
Distributed under the MIT License. See `LICENSE` for details.

---

## 👨‍💻 Author
SHRAVANI HANDE

LINKEDIN LINK :  https://www.linkedin.com/in/shravani-hande-a443ab331?utm_source=share_via&utm_content=profile&utm_medium=member_android

GITHUB LINK : https://github.com/shravani120625/Task-Scheduler-Optimization-Engine.git
