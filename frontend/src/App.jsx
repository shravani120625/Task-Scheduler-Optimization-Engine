import React, { useState, useEffect } from "react";

const API_BASE = 
  window.location.port === "5173" 
    ? "http://127.0.0.1:8000" 
    : window.location.origin;

export default function App() {
  const [horizon, setHorizon] = useState(72);
  const [objective, setObjective] = useState("lateness");
  
  // CP-SAT solver states
  const [cpsatPlan, setCpsatPlan] = useState([]);
  const [cpsatKpis, setCpsatKpis] = useState(null);
  
  // Greedy heuristic states
  const [greedyPlan, setGreedyPlan] = useState([]);
  const [greedyKpis, setGreedyKpis] = useState(null);

  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);
  const [selectedTaskId, setSelectedTaskId] = useState("T4"); // Default to show comparison
  const [history, setHistory] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  const [activeStep, setActiveStep] = useState(1);

  // Mouse Glow Cursor position tracking for Awwwards backdrop
  useEffect(() => {
    const handleMouseMove = (e) => {
      document.documentElement.style.setProperty("--mouse-x", `${e.clientX}px`);
      document.documentElement.style.setProperty("--mouse-y", `${e.clientY}px`);
    };
    window.addEventListener("mousemove", handleMouseMove);
    return () => window.removeEventListener("mousemove", handleMouseMove);
  }, []);

  // Static tasks metadata dictionary to show on click
  const tasksMetadata = {
    T1: { name: "Database Schema Design", prio: 3, ddl: 24, skill: "backend", deps: "None" },
    T2: { name: "Create React UI Views", prio: 2, ddl: 32, skill: "frontend", deps: "T1" },
    T3: { name: "QA Integration Testing", prio: 5, ddl: 20, skill: "qa", deps: "T1" },
    T4: { name: "Configure API Gateway", prio: 1, ddl: 40, skill: "backend", deps: "None" },
    T5: { name: "Perform Security Audit", prio: 4, ddl: 30, skill: "qa", deps: "T1" },
    T6: { name: "Bind Redux State Store", prio: 3, ddl: 48, skill: "frontend", deps: "T2" },
    T7: { name: "Containerize microservices", prio: 2, ddl: 36, skill: "backend", deps: "None" },
    T8: { name: "Smoke Testing", prio: 5, ddl: 16, skill: "qa", deps: "None" }
  };

  const skillColors = {
    backend: { bg: "rgba(99, 102, 241, 0.75)", border: "#818cf8", light: "rgba(99, 102, 241, 0.15)" },
    frontend: { bg: "rgba(6, 182, 212, 0.75)", border: "#00f2fe", light: "rgba(6, 182, 212, 0.15)" },
    qa: { bg: "rgba(16, 185, 129, 0.75)", border: "#34d399", light: "rgba(16, 185, 129, 0.15)" },
    default: { bg: "rgba(168, 85, 247, 0.75)", border: "#c084fc", light: "rgba(168, 85, 247, 0.15)" }
  };

  const getTaskColor = (tid) => {
    const meta = tasksMetadata[tid] || { skill: "default" };
    return skillColors[meta.skill] || skillColors.default;
  };

  // Check if a task is scheduled late
  const isTaskLate = (tid, endHour) => {
    const meta = tasksMetadata[tid];
    if (!meta) return false;
    return endHour > meta.ddl;
  };

  // Run solver solve
  const runParallelSolve = async () => {
    setError(null);
    setSuccessMsg(null);
    try {
      const resCpsat = await fetch(`${API_BASE}/solve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ engine: "cpsat", horizon, objective }),
      });
      const dataCpsat = await resCpsat.json();

      const resGreedy = await fetch(`${API_BASE}/solve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ engine: "greedy", horizon, objective }),
      });
      const dataGreedy = await resGreedy.json();

      if (!resCpsat.ok || !resGreedy.ok) {
        throw new Error(dataCpsat.detail || dataGreedy.detail || "Solver optimization failed.");
      }

      setCpsatPlan(dataCpsat.plan);
      setCpsatKpis(dataCpsat.kpis);

      setGreedyPlan(dataGreedy.plan);
      setGreedyKpis(dataGreedy.kpis);

      loadHistory();
    } catch (err) {
      setError(err.message);
    }
  };

  // What-If Form States
  const [newTaskId, setNewTaskId] = useState("T9");
  const [newTaskDuration, setNewTaskDuration] = useState(4);
  const [newTaskDeadline, setNewTaskDeadline] = useState(48);
  const [newTaskPriority, setNewTaskPriority] = useState(3);
  const [newTaskSkill, setNewTaskSkill] = useState("backend");
  const [newTaskDeps, setNewTaskDeps] = useState("");

  const [capacityResId, setCapacityResId] = useState("R1");
  const [capacityEndHour, setCapacityEndHour] = useState(19);

  // Execute What-If sandbox on both engines
  const simulateWhatIf = async (type) => {
    setError(null);
    setSuccessMsg(null);
    
    const requestPayload = {
      horizon,
      objective,
      add_task: type === "task" ? {
        task_id: newTaskId,
        duration_h: Number(newTaskDuration),
        deadline_h: Number(newTaskDeadline),
        priority: Number(newTaskPriority),
        skill: newTaskSkill,
        depends_on: newTaskDeps
      } : null,
      change_capacity: type === "capacity" ? {
        res_id: capacityResId,
        shift_end_h: Number(capacityEndHour)
      } : null
    };

    try {
      const responseCpsat = await fetch(`${API_BASE}/whatif`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...requestPayload, engine: "cpsat" }),
      });
      const dataCpsat = await responseCpsat.json();

      const responseGreedy = await fetch(`${API_BASE}/whatif`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...requestPayload, engine: "greedy" }),
      });
      const dataGreedy = await responseGreedy.json();

      if (!responseCpsat.ok || !responseGreedy.ok) {
        throw new Error(dataCpsat.detail || dataGreedy.detail || "What-if simulation failed.");
      }

      setCpsatPlan(dataCpsat.plan);
      setCpsatKpis(dataCpsat.kpis);

      setGreedyPlan(dataGreedy.plan);
      setGreedyKpis(dataGreedy.kpis);
      
      setSuccessMsg("Simulation completed successfully! Gantt charts updated.");
    } catch (err) {
      setError(err.message);
    }
  };

  const loadHistory = async () => {
    try {
      const response = await fetch(`${API_BASE}/runs`);
      const data = await response.json();
      if (response.ok) {
        setHistory(data);
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    runParallelSolve();
  }, [horizon, objective]);

  // Generate ticks
  const timelineTicks = [];
  const tickInterval = horizon <= 24 ? 4 : horizon <= 48 ? 6 : 12;
  for (let i = 0; i <= horizon; i += tickInterval) {
    timelineTicks.push(i);
  }

  // Resources list (standard order)
  const resourcesList = ["R1", "R2", "R3"];

  // Fetch details of selected task to compare allocations
  const getCompareDetails = () => {
    if (!selectedTaskId) return null;
    const meta = tasksMetadata[selectedTaskId] || {
      name: "Custom Simulated Task",
      prio: newTaskPriority,
      ddl: newTaskDeadline,
      skill: newTaskSkill,
      deps: newTaskDeps || "None"
    };

    const cpsatAlloc = cpsatPlan.find(p => p.task_id === selectedTaskId);
    const greedyAlloc = greedyPlan.find(p => p.task_id === selectedTaskId);

    return {
      task_id: selectedTaskId,
      ...meta,
      cpsatRes: cpsatAlloc ? cpsatAlloc.res_id : "N/A",
      cpsatStart: cpsatAlloc ? cpsatAlloc.start : 0,
      cpsatEnd: cpsatAlloc ? cpsatAlloc.end : 0,
      cpsatLateness: cpsatAlloc ? Math.max(0, cpsatAlloc.end - meta.ddl) : 0,
      greedyRes: greedyAlloc ? greedyAlloc.res_id : "N/A",
      greedyStart: greedyAlloc ? greedyAlloc.start : 0,
      greedyEnd: greedyAlloc ? greedyAlloc.end : 0,
      greedyLateness: greedyAlloc ? Math.max(0, greedyAlloc.end - meta.ddl) : 0,
    };
  };

  const compareDetails = getCompareDetails();

  return (
    <div style={{ position: "relative" }}>
      {/* Immersive cursor glowing backdrop */}
      <div className="interactive-glow-bg"></div>

      <div className="app-container">
        
        {/* Header Hero Banner */}
        <section className="hero-section" style={{ padding: "4rem 1rem 3rem 1rem" }}>
          <div className="hero-tagline">
            <span>🎓</span> Interactive Optimization Walkthrough
          </div>
          <h1 className="hero-title" style={{ fontSize: "3.5rem", marginBottom: "1rem" }}>A.I. Task Scheduler Simulator</h1>
          <p className="hero-subtitle" style={{ fontSize: "1.15rem", marginBottom: "2rem" }}>
            See why mathematical solvers outperform simple scheduling rules. Observe how global constraint satisfaction solves dependencies, matches skills, and avoids deadlines lateness.
          </p>
        </section>

        {/* 💡 Step-by-Step Explanation Guide */}
        <div className="aww-card" style={{ marginBottom: "2.5rem", borderLeft: "4px solid var(--color-secondary)" }}>
          <h3 style={{ fontFamily: "var(--font-display)", color: "var(--color-secondary)", marginBottom: "1rem", fontSize: "1.2rem" }}>
            📖 Interactive Walkthrough Tour
          </h3>
          
          <div style={{ display: "flex", gap: "1rem", marginBottom: "1.25rem", flexWrap: "wrap" }}>
            <button 
              onClick={() => setActiveStep(1)} 
              className={`aww-btn ${activeStep === 1 ? "" : "active-inactive"}`} 
              style={{ padding: "0.4rem 1rem", fontSize: "0.85rem", background: activeStep === 1 ? "var(--color-secondary)" : "rgba(255,255,255,0.02)", color: activeStep === 1 ? "#000" : "#fff" }}
            >
              Step 1: The Bottleneck Problem
            </button>
            <button 
              onClick={() => setActiveStep(2)} 
              className={`aww-btn ${activeStep === 2 ? "" : "active-inactive"}`} 
              style={{ padding: "0.4rem 1rem", fontSize: "0.85rem", background: activeStep === 2 ? "var(--color-secondary)" : "rgba(255,255,255,0.02)", color: activeStep === 2 ? "#000" : "#fff" }}
            >
              Step 2: CP-SAT Global Solves
            </button>
            <button 
              onClick={() => setActiveStep(3)} 
              className={`aww-btn ${activeStep === 3 ? "" : "active-inactive"}`} 
              style={{ padding: "0.4rem 1rem", fontSize: "0.85rem", background: activeStep === 3 ? "var(--color-secondary)" : "rgba(255,255,255,0.02)", color: activeStep === 3 ? "#000" : "#fff" }}
            >
              Step 3: Click to Compare
            </button>
          </div>

          <div style={{ fontSize: "0.95rem", color: "var(--text-secondary)", lineHeight: "1.6" }}>
            {activeStep === 1 && (
              <p>
                🔴 <strong>Look at the Greedy Heuristic on the right:</strong> Heuristic schedulers process tasks one-by-one. It scheduled <strong>T8</strong> first. When it reached task <strong>T4</strong> (API Gateway Setup), its preferred resource <strong>R3</strong> was already busy, forcing T4 to start late. Notice the pulsing red <strong>⚠️ LATE</strong> warning box on <strong>T4</strong>. This sequentially caused a massive <strong>25-hour delay</strong> for the project.
              </p>
            )}
            {activeStep === 2 && (
              <p>
                🟢 <strong>Look at Google OR-Tools CP-SAT on the left:</strong> Constraint solvers do not process sequentially; they check all possibilities at once. It successfully scheduled <strong>T4</strong> on-time by shifting <strong>T7</strong> forward. The result is a perfect <strong>100% on-time completion</strong> track with 0 hours of lateness!
              </p>
            )}
            {activeStep === 3 && (
              <p>
                🔍 <strong>Click any colored block on either timeline below:</strong> Selecting a task will highlight it on both graphs and open the <strong>Task Inspector</strong>. This compares exactly how long the task took, who worked on it, and whether it missed its deadline under both solvers.
              </p>
            )}
          </div>
        </div>

        {/* Dynamic Warning/Success Notifications */}
        {error && (
          <div className="aww-card" style={{ marginBottom: "2rem", padding: "1.25rem 2rem", borderColor: "var(--color-danger)", background: "rgba(255,0,127,0.05)" }}>
            <span style={{ color: "var(--color-danger)", fontWeight: 700 }}>⚠️ Solver Alert:</span> <span style={{ color: "var(--text-secondary)" }}>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="aww-card" style={{ marginBottom: "2rem", padding: "1.25rem 2rem", borderColor: "var(--color-success)", background: "rgba(16,185,129,0.05)" }}>
            <span style={{ color: "var(--color-success)", fontWeight: 700 }}>✅ Success:</span> <span style={{ color: "var(--text-secondary)" }}>{successMsg}</span>
          </div>
        )}

        {/* Global Controls HUD */}
        <div className="aww-card" style={{ marginBottom: "3rem", padding: "1.5rem 2rem" }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "2rem" }}>
            <div style={{ display: "flex", gap: "2rem", flexWrap: "wrap" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                <span className="stat-lbl" style={{ textAlign: "left" }}>Simulation Length</span>
                <select className="aww-select" style={{ width: "180px" }} value={horizon} onChange={(e) => setHorizon(Number(e.target.value))}>
                  <option value={24}>24 Hours (1 Day)</option>
                  <option value={48}>48 Hours (2 Days)</option>
                  <option value={72}>72 Hours (3 Days)</option>
                  <option value={96}>96 Hours (4 Days)</option>
                </select>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                <span className="stat-lbl" style={{ textAlign: "left" }}>Scheduling Goal</span>
                <select className="aww-select" style={{ width: "280px" }} value={objective} onChange={(e) => setObjective(e.target.value)}>
                  <option value="lateness">Minimize Missed Deadlines (Lateness)</option>
                  <option value="makespan">Minimize Project Duration (Makespan)</option>
                  <option value="hybrid">Balanced Hybrid (Duration + Lateness)</option>
                </select>
              </div>
            </div>

            <div style={{ display: "flex", gap: "1rem" }}>
              <button className="aww-btn" onClick={runParallelSolve}>
                <span>🔄</span> Recalculate Both
              </button>
              <button className="aww-btn" style={{ background: "rgba(255,255,255,0.03)", color: "white", border: "1px solid rgba(255,255,255,0.08)" }} onClick={() => setShowHistory(!showHistory)}>
                <span>📜</span> Logs {showHistory ? "▲" : "▼"}
              </button>
            </div>
          </div>

          {showHistory && (
            <div style={{ marginTop: "1.5rem", borderTop: "1px solid rgba(255,255,255,0.05)", paddingTop: "1.5rem" }}>
              <h4 style={{ marginBottom: "1rem", fontFamily: "var(--font-display)", color: "var(--color-secondary)" }}>SQLite Solver Log History (Click to restore)</h4>
              <div style={{ display: "flex", gap: "1rem", overflowX: "auto", paddingBottom: "0.5rem" }}>
                {history.map(run => (
                  <div 
                    key={run.id} 
                    style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.05)", padding: "0.75rem 1rem", borderRadius: "12px", cursor: "pointer", fontSize: "0.8rem" }}
                    onClick={() => {
                      setHorizon(run.horizon);
                      setObjective(run.objective);
                      setSuccessMsg(`Restored schedule configuration from Run #${run.id}.`);
                    }}
                  >
                    <div><strong>Run #{run.id}</strong> ({run.engine})</div>
                    <div style={{ color: "var(--text-secondary)", marginTop: "0.25rem" }}>Lateness: {run.kpis.total_lateness_h}h</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 📊 Parallel Gantt Comparison Columns */}
        <div className="comparer-container">
          
          {/* Deck A: CP-SAT Optimal */}
          <div className="solver-deck deck-cpsat" style={{ borderTop: "4px solid var(--color-success)" }}>
            <div className="deck-header">
              <div>
                <h3 className="deck-title">Google OR-Tools Solver</h3>
                <span style={{ fontSize: "0.8rem", color: "var(--color-success)" }}>🤖 Smart Global AI Plan</span>
              </div>
              {cpsatKpis && (
                <div 
                  className="circular-metric" 
                  style={{ borderColor: "var(--color-success)", color: "var(--color-success)", boxShadow: "0 0 15px rgba(16,185,129,0.2)" }}
                >
                  <span style={{ fontSize: "1.3rem", fontWeight: 800 }}>{cpsatKpis.on_time_pct}%</span>
                  <span style={{ fontSize: "0.6rem", textTransform: "uppercase", fontWeight: 700 }}>On-Time</span>
                </div>
              )}
            </div>

            {cpsatKpis && (
              <div className="metric-wrap-layout">
                <div className="stat-item">
                  <div className="stat-val" style={{ color: "var(--color-success)" }}>{cpsatKpis.total_lateness_h}h</div>
                  <div className="stat-lbl">Lateness</div>
                </div>
                <div className="stat-item">
                  <div className="stat-val">{cpsatKpis.tasks}</div>
                  <div className="stat-lbl">Scheduled</div>
                </div>
                <div className="stat-item">
                  <div className="stat-val" style={{ color: "var(--color-secondary)" }}>
                    {Object.values(cpsatKpis.utilization_h).reduce((a, b) => a + b, 0)}h
                  </div>
                  <div className="stat-lbl">Total Work</div>
                </div>
              </div>
            )}

            <div className="gantt-canvas">
              {resourcesList.map(rid => {
                const tasks = cpsatPlan.filter(p => p.res_id === rid);
                return (
                  <div key={rid} className="canvas-row">
                    <span className="row-res-name">{rid}</span>
                    <div className="timeline-strip">
                      {/* Grid Day Markers */}
                      {Array.from({ length: Math.ceil(horizon / 24) }).map((_, idx) => (
                        <div 
                          key={idx} 
                          style={{
                            position: "absolute",
                            left: `${(idx * 24 / horizon) * 100}%`,
                            width: `${(8 / horizon) * 100}%`,
                            height: "100%",
                            background: "rgba(255,255,255,0.015)",
                            borderRight: "1px dashed rgba(255,255,255,0.05)"
                          }}
                        />
                      ))}
                      {/* Bars */}
                      {tasks.map((p, idx) => {
                        const colors = getTaskColor(p.task_id);
                        const isLate = isTaskLate(p.task_id, p.end);
                        return (
                          <div
                            key={idx}
                            className={`task-bar-block ${selectedTaskId === p.task_id ? "is-selected" : ""}`}
                            style={{
                              left: `${(p.start / horizon) * 100}%`,
                              width: `${((p.end - p.start) / horizon) * 100}%`,
                              backgroundColor: isLate ? "rgba(244,63,94,0.8)" : colors.bg,
                              borderColor: isLate ? "var(--color-danger)" : colors.border,
                              boxShadow: isLate ? "0 0 10px rgba(244,63,94,0.4)" : "none"
                            }}
                            onClick={() => setSelectedTaskId(p.task_id)}
                          >
                            {p.task_id} {isLate ? "⚠️ LATE" : ""}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
            <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)", marginTop: "1rem", textAlign: "center" }}>
              💡 <em>CP-SAT reorganizes all tasks concurrently to make sure no deadlines are missed.</em>
            </p>
          </div>

          {/* Deck B: Greedy Heuristic */}
          <div className="solver-deck deck-greedy" style={{ borderTop: "4px solid var(--color-warning)" }}>
            <div className="deck-header">
              <div>
                <h3 className="deck-title">Greedy Rule Heuristic</h3>
                <span style={{ fontSize: "0.8rem", color: "var(--color-warning)" }}>⚠️ Simple Sequential Plan</span>
              </div>
              {greedyKpis && (
                <div 
                  className="circular-metric" 
                  style={{ borderColor: "var(--color-warning)", color: "var(--color-warning)", boxShadow: "0 0 15px rgba(245,158,11,0.2)" }}
                >
                  <span style={{ fontSize: "1.3rem", fontWeight: 800 }}>{greedyKpis.on_time_pct}%</span>
                  <span style={{ fontSize: "0.6rem", textTransform: "uppercase", fontWeight: 700 }}>On-Time</span>
                </div>
              )}
            </div>

            {greedyKpis && (
              <div className="metric-wrap-layout">
                <div className="stat-item">
                  <div className="stat-val" style={{ color: "var(--color-danger)" }}>{greedyKpis.total_lateness_h}h</div>
                  <div className="stat-lbl">Lateness</div>
                </div>
                <div className="stat-item">
                  <div className="stat-val">{greedyKpis.tasks}</div>
                  <div className="stat-lbl">Scheduled</div>
                </div>
                <div className="stat-item">
                  <div className="stat-val" style={{ color: "var(--color-secondary)" }}>
                    {Object.values(greedyKpis.utilization_h).reduce((a, b) => a + b, 0)}h
                  </div>
                  <div className="stat-lbl">Total Work</div>
                </div>
              </div>
            )}

            <div className="gantt-canvas">
              {resourcesList.map(rid => {
                const tasks = greedyPlan.filter(p => p.res_id === rid);
                return (
                  <div key={rid} className="canvas-row">
                    <span className="row-res-name">{rid}</span>
                    <div className="timeline-strip">
                      {/* Grid Day Markers */}
                      {Array.from({ length: Math.ceil(horizon / 24) }).map((_, idx) => (
                        <div 
                          key={idx} 
                          style={{
                            position: "absolute",
                            left: `${(idx * 24 / horizon) * 100}%`,
                            width: `${(8 / horizon) * 100}%`,
                            height: "100%",
                            background: "rgba(255,255,255,0.015)",
                            borderRight: "1px dashed rgba(255,255,255,0.05)"
                          }}
                        />
                      ))}
                      {/* Bars */}
                      {tasks.map((p, idx) => {
                        const colors = getTaskColor(p.task_id);
                        const isLate = isTaskLate(p.task_id, p.end);
                        return (
                          <div
                            key={idx}
                            className={`task-bar-block ${selectedTaskId === p.task_id ? "is-selected" : ""} ${isLate ? "animate-pulse-slow" : ""}`}
                            style={{
                              left: `${(p.start / horizon) * 100}%`,
                              width: `${((p.end - p.start) / horizon) * 100}%`,
                              backgroundColor: isLate ? "rgba(244,63,94,0.8)" : colors.bg,
                              borderColor: isLate ? "var(--color-danger)" : colors.border,
                              boxShadow: isLate ? "0 0 10px rgba(244,63,94,0.6)" : "none"
                            }}
                            onClick={() => setSelectedTaskId(p.task_id)}
                          >
                            {p.task_id} {isLate ? "⚠️ LATE" : ""}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
            <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)", marginTop: "1rem", textAlign: "center" }}>
              💡 <em>Sequential planning lacks foresight, causing tasks like T4 to miss deadlines.</em>
            </p>
          </div>

        </div>

        {/* 🔍 Comparative Inspector Deck */}
        <div className="aww-card inspector-deck" style={{ marginBottom: "3rem" }}>
          {compareDetails ? (
            <>
              <div>
                <h3 className="deck-title" style={{ color: "var(--color-secondary)", marginBottom: "1rem" }}>
                  🔍 Inspecting Task: {compareDetails.task_id} — {compareDetails.name}
                </h3>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", fontSize: "0.9rem", color: "var(--text-secondary)" }}>
                  <div><strong>Required Skill:</strong> <span style={{ textTransform: "uppercase", background: "rgba(255,255,255,0.05)", padding: "0.2rem 0.5rem", borderRadius: 4, fontSize: "0.75rem", color: "#fff" }}>{compareDetails.skill}</span></div>
                  <div><strong>Deadline Target:</strong> Hour {compareDetails.ddl}</div>
                  <div><strong>Priority Importance:</strong> Level {compareDetails.prio} of 5</div>
                  <div><strong>Prerequisite Dependencies:</strong> {compareDetails.deps}</div>
                </div>
              </div>
              
              <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem", borderLeft: "1px solid rgba(255,255,255,0.05)", paddingLeft: "2rem" }}>
                <div>
                  <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--color-success)", letterSpacing: "0.05em" }}>CP-SAT ENGINE (OPTIMAL PLAN)</span>
                  <div style={{ fontSize: "1.1rem", fontWeight: 700 }}>Resource {compareDetails.cpsatRes} : {compareDetails.cpsatStart}h - {compareDetails.cpsatEnd}h</div>
                  <span style={{ fontSize: "0.8rem", color: compareDetails.cpsatLateness > 0 ? "var(--color-danger)" : "var(--color-success)" }}>
                    {compareDetails.cpsatLateness > 0 ? `⚠️ Delayed by ${compareDetails.cpsatLateness} hours` : "✅ Completed On-Time!"}
                  </span>
                </div>

                <div>
                  <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--color-warning)", letterSpacing: "0.05em" }}>GREEDY ENGINE (BASELINE PLAN)</span>
                  <div style={{ fontSize: "1.1rem", fontWeight: 700 }}>Resource {compareDetails.greedyRes} : {compareDetails.greedyStart}h - {compareDetails.greedyEnd}h</div>
                  <span style={{ fontSize: "0.8rem", color: compareDetails.greedyLateness > 0 ? "var(--color-danger)" : "var(--color-success)" }}>
                    {compareDetails.greedyLateness > 0 ? `⚠️ Delayed by ${compareDetails.greedyLateness} hours` : "✅ Completed On-Time!"}
                  </span>
                </div>
              </div>
            </>
          ) : (
            <div style={{ gridColumn: "span 2", textAlign: "center", color: "var(--text-muted)", padding: "1rem 0" }}>
              💡 Select any scheduled task block from either timeline to compare its execution performance.
            </div>
          )}
        </div>

        {/* 🔬 What-If Simulator HUD */}
        <div className="aww-card">
          <h3 className="deck-title" style={{ marginBottom: "1rem", color: "var(--color-secondary)" }}>🔬 What-If Planning Sandbox</h3>
          <p style={{ fontSize: "0.9rem", color: "var(--text-secondary)", marginBottom: "2rem" }}>
            Tweak constraints dynamically. Both optimization engines will solve the new configurations in parallel.
          </p>

          <div className="control-deck-row">
            
            {/* Column A: Shifts */}
            <div style={{ borderRight: "1px solid rgba(255,255,255,0.05)", paddingRight: "2rem" }}>
              <h4 style={{ fontSize: "1rem", color: "var(--color-warning)", marginBottom: "1.25rem" }}>⏳ Capacity Overtime</h4>
              <div className="input-block">
                <label>Select Team Member</label>
                <select className="aww-select" value={capacityResId} onChange={(e) => setCapacityResId(e.target.value)}>
                  <option value="R1">R1 (Backend | QA)</option>
                  <option value="R2">R2 (Frontend)</option>
                  <option value="R3">R3 (Backend | Frontend)</option>
                </select>
              </div>

              <div className="input-block">
                <label>Extended Daily Shift End (Hour)</label>
                <input 
                  className="aww-input"
                  type="number"
                  value={capacityEndHour}
                  onChange={(e) => setCapacityEndHour(Number(e.target.value))}
                  min={12}
                  max={24}
                />
              </div>

              <button className="aww-btn" style={{ width: "100%" }} onClick={() => simulateWhatIf("capacity")}>
                Simulate Overtime Shift
              </button>
            </div>

            {/* Column B: Custom task */}
            <div>
              <h4 style={{ fontSize: "1rem", color: "var(--color-secondary)", marginBottom: "1.25rem" }}>⚡ Dynamic Task Insertion</h4>
              
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
                <div className="input-block">
                  <label>Task ID</label>
                  <input className="aww-input" type="text" value={newTaskId} onChange={(e) => setNewTaskId(e.target.value)} />
                </div>
                <div className="input-block">
                  <label>Duration (Hours)</label>
                  <input className="aww-input" type="number" value={newTaskDuration} onChange={(e) => setNewTaskDuration(Number(e.target.value))} />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
                <div className="input-block">
                  <label>Target SLA Deadline</label>
                  <input className="aww-input" type="number" value={newTaskDeadline} onChange={(e) => setNewTaskDeadline(Number(e.target.value))} />
                </div>
                <div className="input-block">
                  <label>Priority Rank</label>
                  <select className="aww-select" value={newTaskPriority} onChange={(e) => setNewTaskPriority(Number(e.target.value))}>
                    <option value={1}>1 (Lowest)</option>
                    <option value={2}>2</option>
                    <option value={3}>3 (Normal)</option>
                    <option value={4}>4</option>
                    <option value={5}>5 (Highest)</option>
                  </select>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
                <div className="input-block">
                  <label>Required Skill</label>
                  <select className="aww-select" value={newTaskSkill} onChange={(e) => setNewTaskSkill(e.target.value)}>
                    <option value="backend">Backend</option>
                    <option value="frontend">Frontend</option>
                    <option value="qa">QA</option>
                  </select>
                </div>
                <div className="input-block">
                  <label>Precedence Depends On</label>
                  <input className="aww-input" placeholder="e.g. T1" type="text" value={newTaskDeps} onChange={(e) => setNewTaskDeps(e.target.value)} />
                </div>
              </div>

              <button className="aww-btn" style={{ width: "100%", background: "linear-gradient(135deg, var(--color-primary) 0%, var(--color-secondary) 100%)" }} onClick={() => simulateWhatIf("task")}>
                Inject Task & Run Solvers
              </button>
            </div>

          </div>
        </div>

      </div>
    </div>
  );
}
