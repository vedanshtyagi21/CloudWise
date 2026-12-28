"""Official CloudWise simulation parameters from the ABES brief."""

TARGET_UTILIZATION = 0.70
MINIMUM_INSTANCES = 1
SCALE_UP_DELAY_HOURS = 1
MONTH_HOURS = 720
MONTH_DAYS = 30
STORAGE_INR_PER_GB_MONTH = 2
TRANSFER_INR_PER_GB = 5

INSTANCE_CAPACITY_RPS = {
    "IaaS Small": 100,
    "IaaS Medium": 200,
    "IaaS Large": 400,
    "PaaS": 150,
}
INSTANCE_HOURLY_INR = {
    "IaaS Small": 4,
    "IaaS Medium": 8,
    "IaaS Large": 16,
    "PaaS": 6,
}
RESERVED_DISCOUNT = 0.40
