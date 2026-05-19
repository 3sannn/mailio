from fastapi import APIRouter, Depends
from api.deps import get_current_user

router = APIRouter()

@router.get("/me")
async def get_me(user: dict = Depends(get_current_user)):
    return {"status": "authenticated", "user": user}
