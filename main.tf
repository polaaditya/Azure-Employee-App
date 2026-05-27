locals {
  name_prefix = "${var.project}-${var.environment}"

  common_tags = merge(var.tags, {
    Project     = var.project
    Environment = var.environment
    ManagedBy   = "Terraform"
    Region      = var.location
  })
}

# ─────────────────────────────────────────────
# Resource Group
# ─────────────────────────────────────────────
resource "azurerm_resource_group" "main" {
  name     = "rg-${local.name_prefix}"
  location = var.location
  tags     = local.common_tags
}

# ─────────────────────────────────────────────
# Networking (VNet, Subnets, NSGs, DNS Zones)
# ─────────────────────────────────────────────
module "networking" {
  source = "./modules/networking"

  name_prefix         = local.name_prefix
  location            = var.location
  resource_group_name = azurerm_resource_group.main.name
  tags                = local.common_tags

  vnet_address_space = var.vnet_address_space
  subnet_app_cidr    = var.subnet_app_cidr
  subnet_pe_cidr     = var.subnet_pe_cidr
  subnet_agw_cidr    = var.subnet_agw_cidr
}

# ─────────────────────────────────────────────
# Storage Account (Logging + Function App)
# ─────────────────────────────────────────────
module "storage" {
  source = "./modules/storage"

  name_prefix              = local.name_prefix
  location                 = var.location
  resource_group_name      = azurerm_resource_group.main.name
  tags                     = local.common_tags
  storage_replication_type = var.storage_replication_type

  subnet_pe_id                   = module.networking.subnet_pe_id
  private_dns_zone_blob_id       = module.networking.private_dns_zone_blob_id
  private_dns_zone_queue_id      = module.networking.private_dns_zone_queue_id
  private_dns_zone_table_id      = module.networking.private_dns_zone_table_id
  private_dns_zone_file_id       = module.networking.private_dns_zone_file_id
}

# ─────────────────────────────────────────────
# Cosmos DB (SQL API, Zone Redundant)
# ─────────────────────────────────────────────
module "cosmosdb" {
  source = "./modules/cosmosdb"

  name_prefix             = local.name_prefix
  location                = var.location
  resource_group_name     = azurerm_resource_group.main.name
  tags                    = local.common_tags

  offer_type              = var.cosmos_offer_type
  consistency_level       = var.cosmos_consistency_level
  max_throughput          = var.cosmos_max_throughput

  subnet_pe_id                    = module.networking.subnet_pe_id
  private_dns_zone_cosmos_id      = module.networking.private_dns_zone_cosmos_id
}

# ─────────────────────────────────────────────
# Key Vault
# ─────────────────────────────────────────────
module "key_vault" {
  source = "./modules/key-vault"

  name_prefix                      = local.name_prefix
  location                         = var.location
  resource_group_name              = azurerm_resource_group.main.name
  tags                             = local.common_tags
  sku_name                         = var.key_vault_sku
  soft_delete_retention_days       = var.key_vault_soft_delete_retention_days

  subnet_pe_id                     = module.networking.subnet_pe_id
  private_dns_zone_vault_id        = module.networking.private_dns_zone_vault_id

  # Secrets to store
  cosmos_connection_string         = module.cosmosdb.connection_string
  cosmos_endpoint                  = module.cosmosdb.endpoint
  cosmos_primary_key               = module.cosmosdb.primary_key
  storage_connection_string        = module.storage.connection_string

  # Function App managed identity (principal_id) gets read access
  function_app_principal_id        = module.function_app.principal_id
}

# ─────────────────────────────────────────────
# Function App (Premium Plan, Zone Redundant)
# ─────────────────────────────────────────────
module "function_app" {
  source = "./modules/function-app"

  name_prefix         = local.name_prefix
  location            = var.location
  resource_group_name = azurerm_resource_group.main.name
  tags                = local.common_tags

  sku_name            = var.function_app_sku
  os_type             = var.function_app_os_type
  node_version        = var.node_version

  subnet_app_id                  = module.networking.subnet_app_id
  storage_account_name           = module.storage.account_name
  storage_account_access_key     = module.storage.primary_access_key
  key_vault_id                   = module.key_vault.id
  key_vault_url                  = module.key_vault.vault_uri

  cosmos_endpoint                = module.cosmosdb.endpoint
  cosmos_database_name           = module.cosmosdb.database_name
  cosmos_container_name          = module.cosmosdb.employees_container_name

  log_analytics_workspace_id     = module.storage.log_analytics_workspace_id

  depends_on = [module.key_vault, module.cosmosdb, module.networking]
}

# ─────────────────────────────────────────────
# Static Web App (Frontend)
# ─────────────────────────────────────────────
module "static_web_app" {
  source = "./modules/static-web-app"

  name_prefix         = local.name_prefix
  location            = var.location
  resource_group_name = azurerm_resource_group.main.name
  tags                = local.common_tags
  sku_tier            = var.static_web_app_sku
  sku_size            = var.static_web_app_sku

  github_repo_url     = var.github_repo_url
  github_branch       = var.github_branch
  function_app_url    = module.function_app.default_hostname
}
