# ─────────────────────────────────────────────────────────────────────────────
# Function App Module
# Premium Plan (EP1/EP2) | Zone Redundant | VNet Integration
# System Managed Identity | Key Vault References | Application Insights
# ─────────────────────────────────────────────────────────────────────────────

# ── Application Insights ──────────────────────────────────────────────────────
resource "azurerm_application_insights" "main" {
  name                = "appi-${var.name_prefix}"
  location            = var.location
  resource_group_name = var.resource_group_name
  workspace_id        = var.log_analytics_workspace_id
  application_type    = "Node.JS"
  tags                = var.tags
}

# ── App Service Plan (Premium, Zone Redundant) ────────────────────────────────
resource "azurerm_service_plan" "main" {
  name                    = "asp-${var.name_prefix}"
  location                = var.location
  resource_group_name     = var.resource_group_name
  os_type                 = var.os_type
  sku_name                = var.sku_name     # EP1 or EP2 required for zone redundancy + VNet
  zone_balancing_enabled  = true             # Spread instances across AZs
  tags                    = var.tags
}

# ── Function App ──────────────────────────────────────────────────────────────
resource "azurerm_linux_function_app" "main" {
  name                        = "func-${var.name_prefix}"
  location                    = var.location
  resource_group_name         = var.resource_group_name
  service_plan_id             = azurerm_service_plan.main.id
  storage_account_name        = var.storage_account_name
  storage_account_access_key  = var.storage_account_access_key
  https_only                  = true
  tags                        = var.tags

  # Disable public SCM deploy — use zip deploy via GitHub Actions
  zip_deploy_file = null

  # System-assigned managed identity for Key Vault access
  identity {
    type = "SystemAssigned"
  }

  # VNet integration — route all outbound traffic through VNet
  virtual_network_subnet_id              = var.subnet_app_id
  functions_extension_version            = "~4"

  site_config {
    always_on                              = true          # Premium plan supports always-on
    ftps_state                             = "Disabled"
    http2_enabled                          = true
    minimum_tls_version                    = "1.2"
    vnet_route_all_enabled                 = true          # Force all egress through VNet
    application_insights_key               = azurerm_application_insights.main.instrumentation_key
    application_insights_connection_string = azurerm_application_insights.main.connection_string

    application_stack {
      node_version = var.node_version
    }

    cors {
      allowed_origins     = ["*"]   # Tighten this to Static Web App URL in prod
      support_credentials = false
    }
  }

  # ── App Settings: Key Vault References ──────────────────────────────────────
  # Format: @Microsoft.KeyVault(SecretUri=<versionless URI>)
  # Managed identity authenticates transparently — NO credentials in config
  app_settings = {
    # Runtime
    FUNCTIONS_WORKER_RUNTIME        = "node"
    WEBSITE_NODE_DEFAULT_VERSION    = "~${var.node_version}"
    WEBSITE_RUN_FROM_PACKAGE        = "1"

    # Cosmos DB — pulled from Key Vault at runtime
    COSMOS_ENDPOINT                 = "@Microsoft.KeyVault(SecretUri=${var.key_vault_url}secrets/cosmos-endpoint/)"
    COSMOS_KEY                      = "@Microsoft.KeyVault(SecretUri=${var.key_vault_url}secrets/cosmos-primary-key/)"
    COSMOS_CONNECTION_STRING        = "@Microsoft.KeyVault(SecretUri=${var.key_vault_url}secrets/cosmos-connection-string/)"
    COSMOS_DATABASE_NAME            = var.cosmos_database_name
    COSMOS_CONTAINER_EMPLOYEES      = var.cosmos_container_name

    # Key Vault
    KEY_VAULT_URL                   = var.key_vault_url

    # App Insights
    APPINSIGHTS_INSTRUMENTATIONKEY           = azurerm_application_insights.main.instrumentation_key
    APPLICATIONINSIGHTS_CONNECTION_STRING    = azurerm_application_insights.main.connection_string
    ApplicationInsightsAgent_EXTENSION_VERSION = "~3"

    # CORS origin for frontend — override in tfvars if known at deploy time
    ALLOWED_ORIGIN                  = "*"
    NODE_ENV                        = "production"
  }

  lifecycle {
    ignore_changes = [
      # GitHub Actions manages app_settings for deployment slots
      app_settings["WEBSITE_RUN_FROM_PACKAGE"]
    ]
  }
}

# ── Diagnostic Settings → Log Analytics ──────────────────────────────────────
resource "azurerm_monitor_diagnostic_setting" "function_app" {
  name                       = "diag-${var.name_prefix}"
  target_resource_id         = azurerm_linux_function_app.main.id
  log_analytics_workspace_id = var.log_analytics_workspace_id

  enabled_log {
    category = "FunctionAppLogs"
  }

  metric {
    category = "AllMetrics"
    enabled  = true
  }
}
