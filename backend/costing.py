from math import ceil
try:
    from .config import (INSTANCE_CAPACITY_RPS, INSTANCE_HOURLY_INR, MONTH_DAYS, MONTH_HOURS, MINIMUM_INSTANCES,
                         RESERVED_DISCOUNT, SCALE_UP_DELAY_HOURS, STORAGE_INR_PER_GB_MONTH,
                         TARGET_UTILIZATION, TRANSFER_INR_PER_GB)
except ImportError:
    from config import (INSTANCE_CAPACITY_RPS, INSTANCE_HOURLY_INR, MONTH_DAYS, MONTH_HOURS, MINIMUM_INSTANCES,
                        RESERVED_DISCOUNT, SCALE_UP_DELAY_HOURS, STORAGE_INR_PER_GB_MONTH,
                        TARGET_UTILIZATION, TRANSFER_INR_PER_GB)

def estimate(workload: dict) -> dict:
    curve = workload["trafficCurve"]
    peak = max(MINIMUM_INSTANCES, *curve)
    rates = [(name, "On-demand", INSTANCE_HOURLY_INR[name], False) for name in ("IaaS Small", "IaaS Medium", "IaaS Large")]
    rates += [(name, "Reserved", INSTANCE_HOURLY_INR[name], True) for name in ("IaaS Small", "IaaS Medium", "IaaS Large")]
    rates += [("PaaS", "Managed app instance", INSTANCE_HOURLY_INR["PaaS"], False)]
    lines = []
    for model, deployment, hourly, reserved in rates:
        capacity = INSTANCE_CAPACITY_RPS[model]
        instances = max(MINIMUM_INSTANCES, ceil(peak / (capacity * TARGET_UTILIZATION)))
        compute = hourly * (1 - RESERVED_DISCOUNT if reserved else 1) * MONTH_HOURS * instances
        storage, transfer = workload["storageGb"] * STORAGE_INR_PER_GB_MONTH, workload["dataTransferGb"] * TRANSFER_INR_PER_GB
        lines.append({"model": model, "deployment": deployment, "compute": round(compute, 2),
                      "storage": round(storage, 2), "transfer": round(transfer, 2),
                      "total": round(compute + storage + transfer, 2), "capacity": capacity * instances,
                      "notes": "40% discount; charged for all 720 hours, including idle time." if reserved else f"{instances} instance(s) sized for peak at a 70% target."})
    users = max(1, workload["userCount"])
    lines += [
        {"model": "SaaS", "deployment": "Subscription", "compute": users * 150, "storage": 0, "transfer": 0, "total": users * 150, "capacity": 0, "notes": "₹150 per user per month; unlimited capacity on the fictional rate card."},
        {"model": "On-premise", "deployment": "VM Large equivalent", "compute": round(240000 / 36 + 3000, 2), "storage": round(workload["storageGb"] * 2, 2), "transfer": 0, "total": round(240000 / 36 + 3000 + workload["storageGb"] * 2, 2), "capacity": 400, "notes": "₹2,40,000 amortized over 36 months plus ₹3,000/month upkeep."},
    ]
    recommended = "IaaS Medium" if workload["campusOnly"] or workload["osControl"] else ("IaaS Large" if workload["dataSetGb"] > 200 or peak > 500 else "PaaS")
    service_model = "IaaS" if recommended.startswith("IaaS") else recommended
    why = ("IaaS provides VM-level control for your campus-residency or operating-system requirement; the private cloud deployment fits that constraint." if workload["campusOnly"] or workload["osControl"] else "Your dataset size or peak request rate favors the larger IaaS capacity tier." if recommended == "IaaS Large" else "Managed PaaS fits this workload's traffic profile while reducing operating-system administration.")
    if workload["campusOnly"] or workload["osControl"]:
        deployment, deployment_reason = "Private cloud", "Campus residency or OS-level control needs a dedicated private environment."
    elif workload["dataSetGb"] > 200 and peak > 300:
        deployment, deployment_reason = "Hybrid cloud", "Keep the large dataset in a controlled environment and scale the public-facing tier elastically."
    elif workload["userCount"] > 500:
        deployment, deployment_reason = "Community cloud", "A shared environment can serve a larger group with aligned institutional requirements."
    else:
        deployment, deployment_reason = "Public cloud", "The workload has no campus-only constraint and benefits from on-demand shared infrastructure."
    return {"currency": "INR", "periodDays": MONTH_DAYS, "lines": lines, "recommended": recommended, "serviceModel": service_model, "reason": why,
            "deploymentModel": deployment, "deploymentReason": deployment_reason,
            "assumptions": ["ABES fictional rate card; costs are simulated and no real cloud price is queried.", f"30-day month uses {MONTH_HOURS} hours; storage ₹{STORAGE_INR_PER_GB_MONTH}/GB-month; data transfer out ₹{TRANSFER_INR_PER_GB}/GB.", "IaaS capacities: Small 100, Medium 200, Large 400 req/s. PaaS: 150 req/s.", f"Instance count uses ceiling(peak req/s ÷ (capacity × {TARGET_UTILIZATION:.0%})), minimum {MINIMUM_INSTANCES}."]}

def simulate(workload: dict) -> dict:
    curve = workload["trafficCurve"]
    medium_capacity = INSTANCE_CAPACITY_RPS["IaaS Medium"]
    required_history, points = [], []
    peak_fixed = max(MINIMUM_INSTANCES, *(ceil(r / (medium_capacity * TARGET_UTILIZATION)) for r in curve))
    for hour, req in enumerate(curve):
        needed = max(MINIMUM_INSTANCES, ceil(req / (medium_capacity * TARGET_UTILIZATION)))
        source_index = hour - SCALE_UP_DELAY_HOURS
        serving = max(MINIMUM_INSTANCES, required_history[source_index] if source_index >= 0 else MINIMUM_INSTANCES)
        breach = int(req > serving * medium_capacity * TARGET_UTILIZATION)
        points.append({"hour": hour, "demand": req, "instancesNeeded": needed, "fixedInstances": peak_fixed,
                       "servingInstances": serving, "wastePercent": round(max(0, (peak_fixed - needed) / peak_fixed * 100), 2),
                       "breachHours": breach, "breachAt": serving if breach else None})
        required_history.append(needed)
    fixed_hours, elastic_hours = 24 * peak_fixed, sum(p["instancesNeeded"] for p in points)
    fixed_cost, elastic_cost = fixed_hours * INSTANCE_HOURLY_INR["IaaS Medium"], elastic_hours * INSTANCE_HOURLY_INR["IaaS Medium"]
    return {"points": points, "fixedHours": fixed_hours, "elasticHours": elastic_hours, "fixedCost": fixed_cost,
            "elasticCost": elastic_cost, "saved": fixed_cost - elastic_cost,
            "savingsPercent": round((fixed_cost - elastic_cost) / fixed_cost * 100, 2) if fixed_cost else 0,
            "breachHours": sum(p["breachHours"] for p in points)}
