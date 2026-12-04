import os

os.environ.update(
    {
        "GOOGLE_MAPS_API_KEY": "test-key",
        "SUPABASE_DB_URL": "sqlite://",
        "SUPABASE_URL": "https://example.supabase.co",
        "SUPABASE_PUBLISHABLE_KEY": "test-publishable-key",
        "REMINDERS_ENABLED": "true",
        "ENABLE_DEV_ENDPOINTS": "false",
    }
)
