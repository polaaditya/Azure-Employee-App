# ─────────────────────────────────────────────────────────────────────────────
# Cosmos DB Module
# SQL API | Zone Redundant | Private Endpoint | Public access disabled
# ─────────────────────────────────────────────────────────────────────────────

resource "random_string" "cosmos_suffix" {
  length  = 6
  special = false
  upper   = false
}

resource "azurerm_cosmosdb_account" "main" {
  name                          = "cosmos-${var.name_prefix}-${random_string.cosmos_suffix.result}"
  location                      = var.location
  resource_group_name           = var.resource_group_name
  offer_type                    = var.offer_type
  kind                          = "GlobalDocumentDB"
  tags                          = var.tags

  # Disable ALL public network access — only reachable via private endpoint
  public_network_access_enabled = false
  is_virtual_network_filter_enabled = true
  ip_range_filter               = ""

  # Enable zone redundancy in East US
  geo_location {
    location          = var.location
    failover_priority = 0
    zone_redundant    = true
  }

  consistency_policy {
    consistency_level       = var.consistency_level
    max_interval_in_seconds = var.consistency_level == "BoundedStaleness" ? 300 : null
    max_staleness_prefix    = var.consistency_level == "BoundedStaleness" ? 100000 : null
  }

  # Disable local auth — use Azure AD / managed identity
  local_authentication_disabled = false   # set true if using AAD-only auth

  # Analytical storage for potential future reporting
  analytical_storage_enabled = false

  capabilities {
    name = "EnableServerless"
  }

  backup {
    type               = "Periodic"
    interval_in_minutes = 240
    retention_in_hours  = 720
    storage_redundancy  = "Zone"
  }

  identity {
    type = "SystemAssigned"
  }
}

# ── Database ──────────────────────────────────────────────────────────────────
resource "azurerm_cosmosdb_sql_database" "main" {
  name                = "EmployeeDB"
  resource_group_name = var.resource_group_name
  account_name        = azurerm_cosmosdb_account.main.name
}

# ── Employees Container ───────────────────────────────────────────────────────
resource "azurerm_cosmosdb_sql_container" "employees" {
  name                  = "employees"
  resource_group_name   = var.resource_group_name
  account_name          = azurerm_cosmosdb_account.main.name
  database_name         = azurerm_cosmosdb_sql_database.main.name
  partition_key_path    = "/department"
  partition_key_version = 2

  autoscale_settings {
    max_throughput = var.max_throughput
  }

  indexing_policy {
    indexing_mode = "consistent"

    included_path {
      path = "/*"
    }

    excluded_path {
      path = "/_etag/?"
    }
  }

  unique_key {
    paths = ["/employeeId"]
  }

  conflict_resolution_policy {
    mode                          = "LastWriterWins"
    conflict_resolution_path      = "/_ts"
  }
}

# ── Departments Container ──────────────────────────────────────────────────────
resource "azurerm_cosmosdb_sql_container" "departments" {
  name                  = "departments"
  resource_group_name   = var.resource_group_name
  account_name          = azurerm_cosmosdb_account.main.name
  database_name         = azurerm_cosmosdb_sql_database.main.name
  partition_key_path    = "/id"
  partition_key_version = 2

  autoscale_settings {
    max_throughput = var.max_throughput
  }
}

# ── Private Endpoint ──────────────────────────────────────────────────────────
resource "azurerm_private_endpoint" "cosmos" {
  name                = "pe-cosmos-${var.name_prefix}"
  location            = var.location
  resource_group_name = var.resource_group_name
  subnet_id           = var.subnet_pe_id
  tags                = var.tags

  private_service_connection {
    name                           = "psc-cosmos-${var.name_prefix}"
    private_connection_resource_id = azurerm_cosmosdb_account.main.id
    subresource_names              = ["Sql"]
    is_manual_connection           = false
  }

  private_dns_zone_group {
    name                 = "pdns-cosmos-${var.name_prefix}"
    private_dns_zone_ids = [var.private_dns_zone_cosmos_id]
  }
}
