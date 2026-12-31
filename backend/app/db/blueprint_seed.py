"""Idempotent seed data for blueprint tables (agents, templates, integrations, flags, docs, config)."""

from sqlalchemy.orm import Session
from app.models.blueprint_entities import (
    AIAgent,
    AgentCapability,
    AppConfigVersion,
    BackgroundWorker,
    DocumentationArticle,
    FeatureFlag,
    FreeTrialSettings,
    IntegrationRecord,
    NotificationTemplate,
    PlanAgentAccess,
    SystemBackup,
    SystemSettingKV,
)
from app.models.entities import SubscriptionPlan


def seed_blueprint_defaults(db: Session) -> bool:
    """Seed blueprint catalogue records idempotently (never inserts fake user content)."""
    changed = False

    if db.get(FreeTrialSettings, 1) is None:
        db.add(
            FreeTrialSettings(
                singleton_id=1,
                is_enabled=True,
                duration_days=7,
                trial_plan_slug="pro",
                prevent_repeat_by_email=True,
            )
        )
        changed = True

    if db.query(AppConfigVersion).filter(AppConfigVersion.version_label == "1.0.0").first() is None:
        db.add(
            AppConfigVersion(
                version_label="1.0.0",
                terms_version="1.0",
                privacy_version="1.0",
                min_supported_version="1.0.0",
                is_active=True,
                notes="Initial production blueprint configuration.",
            )
        )
        changed = True

    default_agents = [
        {
            "slug": "device_launcher",
            "name": "App & Settings Assistant",
            "description": "Opens approved Android apps and system settings screens on explicit user request.",
            "purpose": "Launch installed apps and navigate directly to Wi-Fi, Bluetooth, Battery, Display, or Sound settings.",
            "required_permissions": ["app_launch_intent"],
            "capabilities": [
                ("open_app", "Launch Installed App", True),
                ("open_settings", "Open System Settings Screen", False),
            ],
            "min_plan_slug": "pro",
            "sort_order": 1,
        },
        {
            "slug": "torch_utility",
            "name": "Torch & Quick Utility Agent",
            "description": "Toggles device flashlight and checks basic device health status locally.",
            "purpose": "Controls hardware flashlight via Camera Torch API with zero photo capture.",
            "required_permissions": ["camera_torch"],
            "capabilities": [
                ("set_flashlight", "Toggle Flashlight ON/OFF", False),
                ("device_status", "Read Battery/Device Status", False),
            ],
            "min_plan_slug": "pro",
            "sort_order": 2,
        },
        {
            "slug": "dialer_handoff",
            "name": "Dialer Handoff Agent",
            "description": "Pre-fills the native Android Dialer screen without auto-placing any call.",
            "purpose": "Hands off phone numbers to the OS dialer; user always confirms placing the call.",
            "required_permissions": ["dialer_intent"],
            "capabilities": [
                ("dial_number", "Open Dialer (User Confirms Call)", True),
            ],
            "min_plan_slug": "premium",
            "sort_order": 3,
        },
        {
            "slug": "productivity_helper",
            "name": "Focus & Task Reminder Agent",
            "description": "Creates local reminders and task workflows with dormant battery-aware execution.",
            "purpose": "Coordinates user-approved task checklists without reading SMS, calls, or notifications.",
            "required_permissions": ["notifications_post"],
            "capabilities": [
                ("create_reminder", "Create Task Reminder", True),
                ("schedule_focus", "Start Focus Session Timer", False),
            ],
            "min_plan_slug": "free",
            "sort_order": 4,
        },
    ]

    plans = {p.slug: p for p in db.query(SubscriptionPlan).all()}
    rank = {"free": 0, "pro": 1, "premium": 2}
    for spec in default_agents:
        agent = db.query(AIAgent).filter(AIAgent.slug == spec["slug"]).first()
        if agent is None:
            agent = AIAgent(
                slug=spec["slug"],
                name=spec["name"],
                description=spec["description"],
                purpose=spec["purpose"],
                required_permissions=spec["required_permissions"],
                capabilities=[c[0] for c in spec["capabilities"]],
                min_plan_slug=spec["min_plan_slug"],
                sort_order=spec["sort_order"],
                is_enabled=True,
            )
            db.add(agent)
            db.flush()
            for cap_key, disp, req_conf in spec["capabilities"]:
                db.add(
                    AgentCapability(
                        agent_id=agent.id,
                        capability_key=cap_key,
                        display_name=disp,
                        requires_confirmation=req_conf,
                    )
                )
            for p_slug, plan in plans.items():
                allowed = rank.get(p_slug, 0) >= rank.get(spec["min_plan_slug"], 1)
                db.add(
                    PlanAgentAccess(
                        plan_id=plan.id,
                        agent_id=agent.id,
                        is_allowed=allowed,
                    )
                )
            changed = True

    default_templates = [
        ("welcome_onboarding", "system", "Welcome to AI Controller", "Your privacy-first AI assistant is ready. Review your plan and permissions in Profile."),
        ("plan_expiring", "billing", "Subscription Expiring Soon", "Your current subscription period ends soon. Renew to keep agent and priority model access."),
        ("security_mfa_alert", "security", "Security Verification Notice", "A new security verification event occurred on your account."),
        ("maintenance_notice", "system", "Scheduled Maintenance", "Brief platform maintenance is scheduled. Active tasks will safely pause."),
    ]
    for key, cat, title_t, body_t in default_templates:
        if db.query(NotificationTemplate).filter(NotificationTemplate.key == key).first() is None:
            db.add(
                NotificationTemplate(
                    key=key,
                    category=cat,
                    title_template=title_t,
                    body_template=body_t,
                )
            )
            changed = True

    default_integrations = [
        ("payment_gateway", "payments", "Payment Gateway (Stripe / Razorpay)"),
        ("email_smtp", "messaging", "Transactional Email Provider"),
        ("push_fcm", "messaging", "Push Notifications (FCM)"),
        ("object_storage", "storage", "Short-Lived Encrypted File Storage"),
        ("ai_providers_gateway", "ai", "Upstream AI Provider Adapters"),
    ]
    for key, cat, name in default_integrations:
        if db.query(IntegrationRecord).filter(IntegrationRecord.key == key).first() is None:
            db.add(
                IntegrationRecord(
                    key=key,
                    category=cat,
                    display_name=name,
                    is_enabled=(key == "ai_providers_gateway"),
                    status="configured" if key == "ai_providers_gateway" else "unconfigured",
                )
            )
            changed = True

    default_flags = [
        ("voice_chat", "Voice Chat Assistant", True, 100, "Enables explicit-mic voice assistant screen in mobile app."),
        ("chat_export", "User-Initiated Chat Export", True, 100, "Allows users to export their own conversations as JSON/Markdown."),
        ("web_research_tool", "AI Web Research Tool", True, 100, "Enables structured research prompts routed to allowed models."),
        ("data_analysis_tool", "Data Analysis Tool", True, 100, "Enables tabular/CSV/JSON analysis inside AI Tools Hub."),
        ("local_mobile_agents", "Local Mobile Agents", True, 100, "Enables consent-based local Android agent execution."),
        ("strict_cohort_privacy", "Minimum Cohort Privacy Threshold", True, 100, "Suppresses analytics cohorts smaller than threshold."),
    ]
    for key, disp, en, pct, desc in default_flags:
        if db.query(FeatureFlag).filter(FeatureFlag.flag_key == key).first() is None:
            db.add(
                FeatureFlag(
                    flag_key=key,
                    display_name=disp,
                    is_enabled=en,
                    rollout_percent=pct,
                    description=desc,
                )
            )
            changed = True

    default_settings = [
        ("file_retention_minutes", {"minutes": 60}, "Temporary file processing retention window before automatic purge."),
        ("min_cohort_size", {"count": 5}, "Minimum cohort count required before displaying granular analytics."),
        ("max_upload_mb", {"mb": 15}, "Maximum upload file size for user-selected document/image analysis."),
        ("session_timeout_minutes", {"minutes": 60}, "Idle timeout for Super Admin operational sessions."),
    ]
    for key, val, desc in default_settings:
        if db.get(SystemSettingKV, key) is None:
            db.add(SystemSettingKV(key=key, value_json=val, description=desc))
            changed = True

    if db.query(BackgroundWorker).filter(BackgroundWorker.worker_name == "core-cleanup-worker").first() is None:
        db.add(
            BackgroundWorker(
                worker_name="core-cleanup-worker",
                queue_name="maintenance",
                status="idle",
                active_jobs=0,
                version="1.0.0",
            )
        )
        changed = True

    if db.query(SystemBackup).count() == 0:
        db.add(
            SystemBackup(
                backup_ref="policy-baseline",
                backup_type="policy",
                status="pending_schedule",
                size_band="metadata_only",
            )
        )
        changed = True

    default_docs = [
        (
            "runbook-provider-outage",
            "runbook",
            "Provider Outage & Model Disablement",
            "1. Open AI Engine -> Providers.\n2. Inspect failing model test runs.\n3. Toggle the degraded model to Disabled.\n4. Confirm fallback routing serves entitled users.",
            False,
        ),
        (
            "runbook-webhook-delay",
            "runbook",
            "Payment Webhook Delay & Reconciliation",
            "1. Never activate plans from client redirect alone.\n2. Inspect Payments & Billing -> Gateway Orders.\n3. Verify signed webhook receipt and replay idempotency.",
            False,
        ),
        (
            "runbook-mfa-compromise",
            "runbook",
            "Admin Credential Compromise & Emergency Revocation",
            "1. Open Admin Profile -> Active Sessions.\n2. Revoke all other active sessions immediately.\n3. Rotate credentials and TOTP MFA secret.\n4. Review Activity & Audit Logs.",
            False,
        ),
        (
            "faq-privacy-boundary",
            "faq",
            "Can the administrator read my chats or files?",
            "No. Admin APIs are strictly restricted to aggregate counts, plan entitlements, and sanitized system health metadata. Private chats, memories, OTPs, and files are never exposed to the Admin Console.",
            True,
        ),
        (
            "faq-mobile-agents",
            "faq",
            "How do mobile AI agents work safely?",
            "Agents run locally on your Android device only after you grant explicit consent and genuine OS permissions. You can stop any task or revoke permissions at any time.",
            True,
        ),
        (
            "faq-file-retention",
            "faq",
            "What happens to files I select for analysis?",
            "Only the specific file you pick using the system picker is uploaded for processing. Temporary objects are automatically deleted after the retention window or whenever you delete the task.",
            True,
        ),
    ]
    for slug, cat, title, md, is_faq in default_docs:
        if db.query(DocumentationArticle).filter(DocumentationArticle.slug == slug).first() is None:
            db.add(
                DocumentationArticle(
                    slug=slug,
                    category=cat,
                    title=title,
                    content_markdown=md,
                    is_public_faq=is_faq,
                    version=1,
                )
            )
            changed = True

    return changed
