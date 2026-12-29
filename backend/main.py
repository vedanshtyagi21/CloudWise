from contextlib import asynccontextmanager
import os
from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select, text
from sqlalchemy.orm import Session
try:
    from .database import Base, engine, get_db
    from .models import Project, Scenario
    from .costing import estimate, simulate
    from .config import TARGET_UTILIZATION, MINIMUM_INSTANCES, SCALE_UP_DELAY_HOURS, MONTH_HOURS
except ImportError:
    # Vercel's FastAPI service root imports main.py as a top-level module.
    from database import Base, engine, get_db
    from models import Project, Scenario
    from costing import estimate, simulate
    from config import TARGET_UTILIZATION, MINIMUM_INSTANCES, SCALE_UP_DELAY_HOURS, MONTH_HOURS

@asynccontextmanager
async def lifespan(_app):
    try:
        Base.metadata.create_all(bind=engine)
    except Exception:
        # The calculator remains available before a Neon connection is configured.
        pass
    yield

app = FastAPI(title="CloudWise API", version="1.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_credentials=False, allow_methods=["*"], allow_headers=["*"])

class Workload(BaseModel):
    trafficCurve: list[float] = Field(min_length=24, max_length=24)
    storageGb: float = Field(ge=0, le=1000000)
    dataTransferGb: float = Field(ge=0, le=1000000)
    userCount: int = Field(ge=1, le=1000000)
    osControl: bool
    campusOnly: bool
    dataSetGb: float = Field(ge=0, le=1000000)
    @field_validator("trafficCurve")
    @classmethod
    def validate_traffic(cls, value):
        if any(v < 0 or v > 100000 for v in value): raise ValueError("Traffic must be between 0 and 100,000 requests per second.")
        return value

class SaveRequest(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    input: Workload
    @field_validator("name")
    @classmethod
    def trim_name(cls, value):
        value = value.strip()
        if not value: raise ValueError("Scenario name cannot be blank.")
        return value

def result_for(w: Workload):
    data = w.model_dump()
    return {"estimate": estimate(data), "elasticity": simulate(data),
            "systemParameters": {"targetUtilization": TARGET_UTILIZATION, "minimumInstances": MINIMUM_INSTANCES,
                                 "scaleUpDelayHours": SCALE_UP_DELAY_HOURS, "monthHours": MONTH_HOURS}}

@app.get("/health")
def health():
    return {
        "roll_no": os.getenv("ROLL_NO", "2500320101309"),
        "problem": "Problem 2",
        "commit": os.getenv("VERCEL_GIT_COMMIT_SHA") or os.getenv("GIT_COMMIT") or "unknown",
    }

@app.post("/api/estimate")
def calculate(workload: Workload):
    return result_for(workload)

def get_project(db: Session):
    project = db.scalar(select(Project).order_by(Project.id).limit(1))
    if project is None:
        project = Project(name="My Cloud Workloads"); db.add(project); db.commit(); db.refresh(project)
    return project

def scenario_json(scenario: Scenario):
    return {"id": scenario.id, "name": scenario.name, "input": scenario.input, "result": scenario.result,
            "project_id": scenario.project_id, "created_at": scenario.created_at.isoformat() if scenario.created_at else None}

@app.get("/api/scenarios")
def list_scenarios(db: Session = Depends(get_db)):
    project = get_project(db)
    return {"scenarios": [scenario_json(s) for s in db.scalars(select(Scenario).where(Scenario.project_id == project.id).order_by(Scenario.id.desc())).all()]}

@app.post("/api/scenarios", status_code=201)
def save_scenario(payload: SaveRequest, db: Session = Depends(get_db)):
    project = get_project(db)
    result = result_for(payload.input)
    scenario = Scenario(name=payload.name.strip(), input=payload.input.model_dump(), result=result, project_id=project.id)
    db.add(scenario); db.commit(); db.refresh(scenario)
    return {"scenario": scenario_json(scenario), "shareUrl": f"/scenario/{scenario.id}"}

@app.get("/api/scenarios/compare")
def compare_scenarios(id: list[int] = Query(...), db: Session = Depends(get_db)):
    if len(id) != 2 or id[0] == id[1]: raise HTTPException(400, "Choose two different scenarios.")
    scenarios = db.scalars(select(Scenario).where(Scenario.id.in_(id))).all()
    if len(scenarios) != 2: raise HTTPException(404, "One or both scenarios were not found.")
    return {"scenarios": [scenario_json(s) for s in scenarios]}

@app.get("/api/scenarios/{scenario_id}")
def get_scenario(scenario_id: int, db: Session = Depends(get_db)):
    scenario = db.get(Scenario, scenario_id)
    if scenario is None: raise HTTPException(404, "Scenario not found.")
    return {"scenario": scenario_json(scenario)}
