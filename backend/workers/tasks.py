import asyncio
from workers.celery_app import celery_app
from services.intelligence_service import intelligence_service

# Helper to run async code inside a synchronous Celery task
def run_async(coro):
    try:
        loop = asyncio.get_event_loop()
    except RuntimeError:
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
    return loop.run_until_complete(coro)

@celery_app.task(bind=True, name="workers.tasks.process_bulk_csv")
def process_bulk_csv(self, batch_data: list):
    """
    Process a large batch of emails/domains sequentially or in small chunks.
    batch_data: [{"query": "email1@domain.com"}, ...]
    """
    results = []
    total = len(batch_data)
    
    for i, item in enumerate(batch_data):
        query = item.get("query")
        if query:
            # Perform actual intelligence gathering
            res = run_async(intelligence_service.analyze_target(query))
            results.append({"query": query, "result": res})
        
        # Update progress every 5 items or at the end
        if i % 5 == 0 or i == total - 1:
            self.update_state(state='PROGRESS', meta={'current': i + 1, 'total': total})
            
    return {"status": "completed", "results": results}
