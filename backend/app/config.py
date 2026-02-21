from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Supabase
    supabase_url:         str
    supabase_service_key: str

    # Gemini
    gemini_api_key: str
    gemini_model:   str = "gemini-1.5-flash"

    # LHDN
    lhdn_sandbox:        bool   = True
    lhdn_client_id:      str    = ""
    lhdn_client_secret:  str    = ""
    lhdn_base_url:       str    = "https://preprod-api.myinvois.hasil.gov.my"

    # Supplier defaults
    supplier_name:     str = "FreshFlow Sdn Bhd"
    supplier_tin:      str = "C0000000000"
    supplier_brn:      str = "202300000001"
    supplier_sst:      str = ""
    supplier_msic:     str = "46310"
    supplier_activity: str = "Wholesale of fruit and vegetables"
    supplier_phone:    str = "+60000000000"
    supplier_email:    str = "billing@freshflow.my"
    supplier_addr1:    str = "No. 1, Jalan FreshFlow"
    supplier_city:     str = "Kuala Lumpur"
    supplier_postcode: str = "50480"
    supplier_state:    str = "14"


settings = Settings()
