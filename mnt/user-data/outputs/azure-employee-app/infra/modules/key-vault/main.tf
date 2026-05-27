# ─────────────────────────────────────────────────────────────────────────────
# Key Vault Module
# RBAC mode | Private endpoint | Soft delete | Purge protection
# ─────────────────────────────────────────────────────────────────────────────

data "azurerm_client_config" "current" {}

resource "random_string" "kv_suffix" {
  length  = 6
  special = false
  upper   = false
}

resource "azurerm_key_vault" "main" {
  name                            = "kv-${var.name_prefix}-${random_string.kv_suffix.result}"
  location                        = var.location
  resource_group_name             = var.resource_group_name
  sku_name                        = var.sku_name
  tenant_id                       = data.azurerm_client_config.current.tenant_id
  tags                            = var.tags

  # Disable public access — only via private endpoint
  public_network_access_enabled   = false
  network_acls {
    default_action = "Deny"
    bypass         = "AzureServices"
  }

  # Use RBAC instead of access policies (Azure AD native)
  enable_rbac_authorization       = true

  soft_delete_retention_days      = var.soft_delete_retention_days
  purge_protection_enabled        = true
}

# ── Private Endpoint ──────────────────────────────────────────────────────────
resource "azurerm_private_endpoint" "vault" {
  name                = "pe-kv-${var.name_prefix}"
  location            = var.location
  resource_group_name = var.resource_group_name
  subnet_id           = var.subnet_pe_id
  tags                = var.tags

  private_service_connection {
    name                           = "psc-kv-${var.name_prefix}"
    private_connection_resource_id = azurerm_key_vault.main.id
    subresource_names              = ["vault"]
    is_manual_connection           = false
  }

  private_dns_zone_group {
    name                 = "pdns-kv-${var.name_prefix}"
    private_dns_zone_ids = [var.private_dns_zone_vault_id]
  }
}

# ── RBAC: Terraform deployer gets admin access ────────────────────────────────
resource "azurerm_role_assignment" "deployer_admin" {
  scope                = azurerm_key_vault.main.id
  role_definition_name = "Key Vault Administrator"
  principal_id         = data.azurerm_client_config.current.object_id
}

# ── RBAC: Function App managed identity gets read-only access ─────────────────
resource "azurerm_role_assignment" "function_app_reader" {
  scope                = azurerm_key_vault.main.id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = var.function_app_principal_id

  depends_on = [azurerm_key_vault.main]
}

# ── Secrets ───────────────────────────────────────────────────────────────────
resource "azurerm_key_vault_secret" "cosmos_connection_string" {
  name         = "cosmos-connection-string"
  value        = var.cosmos_connection_string
  key_vault_id = azurerm_key_vault.main.id
  content_type = "text/plain"
  tags         = var.tags

  depends_on = [azurerm_role_assignment.deployer_admin]
}

resource "azurerm_key_vault_secret" "cosmos_endpoint" {
  name         = "cosmos-endpoint"
  value        = var.cosmos_endpoint
  key_vault_id = azurerm_key_vault.main.id
  content_type = "text/plain"
  tags         = var.tags

  depends_on = [azurerm_role_assignment.deployer_admin]
}

resource "azurerm_key_vault_secret" "cosmos_primary_key" {
  name         = "cosmos-primary-key"
  value        = var.cosmos_primary_key
  key_vault_id = azurerm_key_vault.main.id
  content_type = "text/plain"
  tags         = var.tags

  depends_on = [azurerm_role_assignment.deployer_admin]
}

resource "azurerm_key_vault_secret" "storage_connection_string" {
  name         = "storage-connection-string"
  value        = var.storage_connection_string
  key_vault_id = azurerm_key_vault.main.id
  content_type = "text/plain"
  tags         = var.tags

  depends_on = [azurerm_role_assignment.deployer_admin]
}
