"""Aggregate API v1 router."""

from fastapi import APIRouter
from app.api.v1 import admin, chat, files, governance, health, operations, providers, subscriptions

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(subscriptions.router)
api_router.include_router(admin.router)
api_router.include_router(providers.router)
api_router.include_router(chat.router)
api_router.include_router(files.router)
api_router.include_router(operations.router)
api_router.include_router(governance.router)
