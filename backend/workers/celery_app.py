# pyrefly: ignore [missing-import]
from celery import Celery
from core.config import get_settings

settings = get_settings()

celery_app = Celery(
    "mailio_workers",
    broker=settings.REDIS_URL,
    backend=settings.REDIS_URL,
    include=["workers.tasks"]
)

celery_app.conf.task_routes = {
    "workers.tasks.process_bulk_csv": "main-queue"
}
