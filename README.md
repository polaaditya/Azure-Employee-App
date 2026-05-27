# 🏢 Azure Employee Directory

> **Enterprise-grade 3-tier web application** on Azure — React SPA + Azure Functions API + Cosmos DB, secured with private endpoints, managed identity, and Key Vault. Fully automated with Terraform IaC and GitHub Actions CI/CD.

---

## 📋 Table of Contents

1. [Architecture Overview](#-architecture-overview)
2. [Security Design](#-security-design)
3. [Repository Structure](#-repository-structure)
4. [Prerequisites](#-prerequisites)
5. [Quick Start (Local Dev)](#-quick-start-local-dev)
6. [Infrastructure Deployment](#-infrastructure-deployment)
7. [Seeding Sample Data](#-seeding-sample-data)
8. [CI/CD Pipeline Setup](#-cicd-pipeline-setup)
9. [Running Tests](#-running-tests)
10. [Multi-Environment Strategy](#-multi-environment-strategy)
11. [Secrets Management](#-secrets-management)
12. [High Availability & Zone Redundancy](#-high-availability--zone-redundancy)
13. [Monitoring & Logging](#-monitoring--logging)
14. [GitHub Repository Setup](#-github-repository-setup)
15. [Troubleshooting](#-troubleshooting)
16. [Cost Estimates](#-cost-estimates)

---

## 🏗️ Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           EAST US  (Multi-AZ)                           │
│                                                                         │
│  ┌─────────────────┐     HTTPS      ┌──────────────────────────────┐   │
│  │  Azure Static   │ ─────────────► │   Azure Function App (EP1)   │   │
│  │   Web Apps      │                │   Node.js 18 — VNet Integrated│   │
│  │  (React SPA)    │                │   System Managed Identity     │   │
│  └─────────────────┘                └──────────────┬───────────────┘   │
│         │ CDN                                       │ VNet Integration   │
│         │                    ┌──────────────────────▼───────────────┐   │
│         │                    │         Virtual Network               │   │
│         │                    │  ┌──────────────┐  ┌──────────────┐  │   │
│         │                    │  │  snet-app    │  │  snet-pe     │  │   │
│         │                    │  │  10.x.1.0/24 │  │  10.x.2.0/24 │  │   │
│         │                    │  │  NSG: strict │  │  NSG: strict │  │   │
│         │                    │  └──────┬───────┘  └──────┬───────┘  │   │
│         │                    └─────────┼─────────────────┼──────────┘   │
│         │                             │ Private Endpoints │             │
│         │                    ┌────────▼─────────────────▼──────────┐   │
│         │                    │  ┌─────────────┐  ┌──────────────┐  │   │
│         │                    │  │  Cosmos DB  │  │  Key Vault   │  │   │
│         │                    │  │  SQL API    │  │  Secrets     │  │   │
│         │                    │  │  Zone Redun.│  │  RBAC mode   │  │   │
│         │                    │  └─────────────┘  └──────────────┘  │   │
│         │                    │  ┌──────────────────────────────┐   │   │
│         │                    │  │     Storage Account (ZRS)    │   │   │
│         │                    │  │  Logs + Function App Storage  │   │   │
│         │                    │  └──────────────────────────────┘   │   │
│         │                    │  ┌──────────────────────────────┐   │   │
│         │                    │  │  Log Analytics + App Insights │   │   │
│         │                    │  └──────────────────────────────┘   │   │
│         │                    └────────────────────────────────────-┘   │
└─────────────────────────────────────────────────────────────────────────┘
```

### Technology Choices

| Layer | Technology | Reason |
|---|---|---|
| Frontend | React + Vite | Fast SPA, small bundle, excellent DX |
| Frontend Host | Azure Static Web Apps | Built-in CDN, free SSL, GitHub integration |
| API | Azure Functions (Node.js 18) | Serverless, VNet-integratable, pay-per-use |
| App Plan | Premium EP1/EP2 | Required for VNet integration + zone redundancy |
| Database | Cosmos DB SQL API | Schema-flexible, globally distributed, zone redundant |
| Secrets | Azure Key Vault | Centralised, audit-logged, RBAC-controlled |
| Logs | Storage Account + Log Analytics | ZRS, queryable, long-term retention |
| Observability | Application Insights | Distributed tracing, live metrics |
| IaC | Terraform | Declarative, state-managed, module-based |
| CI/CD | GitHub Actions | OIDC auth (passwordless), PR previews |

---

## 🔐 Security Design

### Defence-in-Depth Layers

```
Layer 1 — Network Perimeter
  ├── All traffic HTTPS-only (TLS 1.2 minimum)
  ├── Static Web App → Function App over public HTTPS
  └── All other communication within private VNet only

Layer 2 — Network Segmentation
  ├── snet-app: Function App VNet integration (delegation)
  ├── snet-pe:  Private endpoints only (Cosmos, KeyVault, Storage)
  ├── NSG on snet-app: allow HTTPS in from Azure CDN, deny all else
  └── NSG on snet-pe:  allow TCP 443/8081 from snet-app only

Layer 3 — Private Endpoints
  ├── Cosmos DB: no public access, SQL private endpoint only
  ├── Key Vault: public_network_access_enabled = false
  └── Storage:   Blob, Queue, Table, File — all private endpoints

Layer 4 — Identity & Access
  ├── Function App uses System-Assigned Managed Identity
  ├── Key Vault RBAC: Function App = "Key Vault Secrets User" only
  ├── GitHub Actions uses OIDC (no stored credentials)
  └── Cosmos DB: connection string in Key Vault, referenced via KV reference

Layer 5 — Secrets Management
  ├── No credentials in code or environment variables directly
  ├── App Settings use @Microsoft.KeyVault(...) references
  ├── Managed identity resolves secrets transparently at runtime
  └── Key Vault soft-delete + purge protection enabled

Layer 6 — Data Protection
  ├── Storage: TLS 1.2+, versioning, 30-day soft delete
  ├── Cosmos DB: periodic backups, zone-redundant storage
  └── HTTPS-only enforced at every hop

Layer 7 — Observability
  ├── All resources send diagnostic logs to Log Analytics
  ├── Application Insights for distributed tracing
  └── NSG flow logs for network audit
```

---

## 📁 Repository Structure

```
azure-employee-app/
├── .github/
│   └── workflows/
│       ├── infra.yml          # Terraform plan/apply (OIDC auth)
│       ├── backend.yml        # Function App test + deploy
│       ├── frontend.yml       # React test + deploy to SWA
│       └── security.yml       # CodeQL, tfsec, Gitleaks, npm audit
│
├── infra/                     # Terraform IaC
│   ├── providers.tf
│   ├── main.tf                # Root module — composes all modules
│   ├── variables.tf           # All input variables
│   ├── outputs.tf
│   ├── envs/
│   │   ├── dev.tfvars
│   │   ├── staging.tfvars
│   │   └── prod.tfvars
│   └── modules/
│       ├── networking/        # VNet, subnets, NSGs, DNS zones
│       ├── cosmosdb/          # Cosmos account, DB, containers, PE
│       ├── key-vault/         # Key Vault, secrets, RBAC, PE
│       ├── storage/           # Storage account, PE, Log Analytics
│       ├── function-app/      # App plan, Function App, App Insights
│       └── static-web-app/    # Azure SWA
│
├── backend/                   # Azure Functions API (Node.js 18)
│   ├── src/
│   │   ├── cosmos-client.js   # Singleton Cosmos client
│   │   ├── employees/         # GET /api/employees, GET /api/employees/{id}
│   │   └── health/            # GET /api/health
│   ├── tests/
│   │   └── employees.test.js  # Jest unit tests with mocked Cosmos
│   ├── host.json
│   ├── local.settings.json    # .gitignored — local dev only
│   └── package.json
│
├── frontend/                  # React SPA (Vite)
│   ├── src/
│   │   ├── components/
│   │   │   ├── EmployeeTable.jsx
│   │   │   └── EmployeeTable.test.jsx   # Vitest + Testing Library
│   │   ├── hooks/
│   │   │   └── useEmployees.js          # Data fetching hook
│   │   ├── services/
│   │   │   ├── api.js                   # Axios client
│   │   │   └── api.test.js
│   │   ├── App.jsx
│   │   ├── App.css
│   │   └── main.jsx
│   ├── index.html
│   ├── staticwebapp.config.json
│   ├── vite.config.js
│   └── package.json
│
├── scripts/
│   ├── init-backend.sh        # Bootstrap Terraform remote state
│   ├── setup-github-oidc.sh   # Create SP + federated credentials
│   └── seed-cosmos.js         # Seed 30 sample employees
│
├── .gitignore
└── README.md                  # This file
```

---

## ✅ Prerequisites

### Required Tools

| Tool | Min Version | Install |
|---|---|---|
| Azure CLI | 2.55+ | `brew install azure-cli` / [docs.microsoft.com](https://docs.microsoft.com/cli/azure/install-azure-cli) |
| Terraform | 1.5+ | `brew install terraform` / [developer.hashicorp.com](https://developer.hashicorp.com/terraform/install) |
| Node.js | 18+ | `brew install node` / [nodejs.org](https://nodejs.org) |
| Azure Functions Core Tools | 4.x | `npm i -g azure-functions-core-tools@4` |
| Git | 2.40+ | `brew install git` |

### Required Azure Permissions

- `Contributor` on the target subscription (for creating resources)
- `User Access Administrator` on the subscription (for RBAC assignments)
- `Application Administrator` in Azure AD (for creating service principals)

### Optional (Local Development)

- [Azure Cosmos DB Emulator](https://docs.microsoft.com/azure/cosmos-db/local-emulator) for offline development

---

## ⚡ Quick Start (Local Dev)

### 1. Clone and install

```bash
git clone https://github.com/YOUR_ORG/azure-employee-app.git
cd azure-employee-app

# Install backend deps
cd backend && npm install && cd ..

# Install frontend deps
cd frontend && npm install && cd ..
```

### 2. Start Cosmos DB Emulator (optional)

```bash
# Windows:
"C:\Program Files\Azure Cosmos DB Emulator\CosmosDB.Emulator.exe"

# macOS (Docker):
docker pull mcr.microsoft.com/cosmosdb/linux/azure-cosmos-emulator
docker run -p 8081:8081 -p 10251:10251 -p 10252:10252 -p 10253:10253 -p 10254:10254 \
  -m 3g --cpus=2.0 \
  --name=test-linux-emulator \
  -e AZURE_COSMOS_EMULATOR_PARTITION_COUNT=10 \
  -e AZURE_COSMOS_EMULATOR_ENABLE_DATA_PERSISTENCE=true \
  mcr.microsoft.com/cosmosdb/linux/azure-cosmos-emulator
```

### 3. Seed local Cosmos with sample data

```bash
cd scripts
COSMOS_CONNECTION_STRING="AccountEndpoint=https://localhost:8081/;AccountKey=C2y6yDjf5/R+ob0N8A7Cgv30VRDJIWEHLM+4QDU5DE2nQ9nDuVTqobD4b8mGGyPMbIZnqyMZyEFbzbOkM+A8A==" \
COSMOS_DATABASE_NAME="EmployeeDB" \
node seed-cosmos.js
```

### 4. Run the backend locally

```bash
cd backend
# local.settings.json already configured for emulator
func start
# API available at http://localhost:7071/api
```

### 5. Run the frontend locally

```bash
cd frontend
npm run dev
# App available at http://localhost:5173
# Vite proxies /api → http://localhost:7071/api
```

---

## 🏗️ Infrastructure Deployment

### Step 1 — Login to Azure

```bash
az login
az account set --subscription "YOUR_SUBSCRIPTION_ID"
az account show  # Confirm correct subscription
```

### Step 2 — Bootstrap Terraform Remote State

> Run once per environment before first `terraform init`.

```bash
chmod +x scripts/init-backend.sh

# Bootstrap dev state storage
./scripts/init-backend.sh dev

# Bootstrap staging
./scripts/init-backend.sh staging

# Bootstrap prod
./scripts/init-backend.sh prod
```

This creates a dedicated Resource Group + Storage Account for Terraform state, with:
- ZRS replication (zone-redundant)
- Blob versioning enabled (state file history)
- Public access disabled

The script outputs the exact `terraform init` command to run.

### Step 3 — Configure tfvars

Edit the appropriate env file with your subscription ID and GitHub repo URL:

```bash
# For dev:
vim infra/envs/dev.tfvars
# Update:
#   subscription_id = "YOUR_SUBSCRIPTION_ID"
#   github_repo_url = "https://github.com/YOUR_ORG/azure-employee-app"
```

### Step 4 — Terraform Init

```bash
cd infra

terraform init \
  -backend-config="resource_group_name=rg-tfstate-dev" \
  -backend-config="storage_account_name=<SA_NAME_FROM_SCRIPT>" \
  -backend-config="container_name=tfstate" \
  -backend-config="key=employee-app-dev.tfstate"
```

### Step 5 — Plan

```bash
terraform plan -var-file=envs/dev.tfvars -out=tfplan
```

Review the plan carefully. Expected resource count: ~35 resources.

### Step 6 — Apply

```bash
terraform apply tfplan
```

Expected deploy time: **8–12 minutes**.

### Step 7 — Capture Outputs

```bash
terraform output function_app_name
terraform output static_web_app_url
terraform output key_vault_uri
# Note: sensitive outputs require -json or explicit name
terraform output -raw static_web_app_api_key
```

---

## 🌱 Seeding Sample Data

After infrastructure is deployed, seed Cosmos DB with 30 sample employees:

```bash
# Get the connection string from Key Vault
COSMOS_CS=$(az keyvault secret show \
  --vault-name "$(terraform -chdir=infra output -raw key_vault_uri | grep -oP 'kv-[^.]*')" \
  --name "cosmos-connection-string" \
  --query value -o tsv)

cd scripts
COSMOS_CONNECTION_STRING="$COSMOS_CS" \
COSMOS_DATABASE_NAME="EmployeeDB" \
node seed-cosmos.js
```

The seed script creates:
- **30 employees** across 8 departments
- **8 department records** in a separate container
- Upserts are idempotent — safe to run multiple times

---

## 🚀 CI/CD Pipeline Setup

### Step 1 — Create OIDC Service Principal

```bash
chmod +x scripts/setup-github-oidc.sh

./scripts/setup-github-oidc.sh YOUR_ORG azure-employee-app prod
```

This creates a passwordless federated identity — **no client secrets stored anywhere**.

### Step 2 — Add GitHub Repository Secrets

Go to **GitHub → Settings → Secrets and variables → Actions → New repository secret**:

| Secret Name | Value | Description |
|---|---|---|
| `ARM_CLIENT_ID` | `<from OIDC script output>` | SP App ID |
| `ARM_TENANT_ID` | `<from OIDC script output>` | Azure AD Tenant ID |
| `ARM_SUBSCRIPTION_ID` | `<your subscription ID>` | Azure Subscription ID |
| `TF_STATE_RESOURCE_GROUP` | `rg-tfstate-dev` | Terraform state RG |
| `TF_STATE_STORAGE_ACCOUNT` | `<from init-backend output>` | Terraform state SA |

### Step 3 — Add GitHub Environment Secrets

Create **Environments** in GitHub (Settings → Environments → New environment) for `dev`, `staging`, `prod`:

For **each environment**, add:

| Secret | Description |
|---|---|
| `FUNCTION_APP_NAME` | e.g. `func-empapp-dev` |
| `AZURE_STATIC_WEB_APPS_API_TOKEN` | From `terraform output static_web_app_api_key` |
| `VITE_API_BASE_URL` | e.g. `https://func-empapp-dev.azurewebsites.net/api` |
| `VITE_FUNCTION_KEY` | Function App host key (from Azure Portal) |
| `SWA_URL` | e.g. `https://your-swa.azurestaticapps.net` |

### Step 4 — Branch Strategy

| Branch | Triggers | Deploys To |
|---|---|---|
| `develop` | Push | Dev (plan only via CI, manual apply) |
| `staging` | Push | Staging (auto apply + deploy) |
| `main` | Push | Prod (auto apply + deploy) |
| Pull Request | Open/Update | Plan only — results posted as PR comment |

### Step 5 — Trigger First Deployment

```bash
git add .
git commit -m "feat: initial deployment"
git push origin develop
```

Watch the Actions tab in GitHub.

---

## 🧪 Running Tests

### Backend (Jest)

```bash
cd backend

# Install deps
npm install

# Run all unit tests
npm test

# Run with coverage report
npm run test:ci

# Watch mode (development)
npm run test:watch
```

Coverage thresholds enforced: **lines 80%, functions 80%, branches 70%**.

Test areas covered:
- Employee list retrieval (with/without filters)
- Single employee lookup (found + not found)
- Input validation (ID length, type checking)
- Error propagation (Cosmos failures → 500)
- Health check logic (healthy + degraded states)
- Data shape validation (required fields, email format, date format)
- Cosmos client singleton behaviour

### Frontend (Vitest + Testing Library)

```bash
cd frontend

# Install deps
npm install

# Run all tests
npm test

# Run with HTML coverage report
npm run test:coverage

# Interactive UI
npm run test:ui

# Watch mode
npm run test:watch
```

Test areas covered:
- `LoadingSpinner` — ARIA role, content
- `ErrorBanner` — error message, retry callback, conditional render
- `EmptyState` — with/without active filters
- `DepartmentBadge` — render, ARIA, unknown departments
- `EmployeeTable` — full render, data display, pagination
- Search input — change handler, controlled value
- Department filter — options count, change handler
- Load More — visibility, callback, disabled state
- Accessibility — table aria-label, toolbar, buttons

### Run All Tests (Root)

```bash
# From project root
npm --prefix backend test
npm --prefix frontend run test
```

---

## 🌍 Multi-Environment Strategy

### Variable isolation

Each environment has its own `.tfvars` file with isolated values:

```
infra/envs/
├── dev.tfvars       # Lower throughput, shorter retention
├── staging.tfvars   # Mid-tier settings, mirrors prod topology
└── prod.tfvars      # Full throughput, premium KV, 90-day retention
```

### State isolation

Each environment has a **separate Terraform state file** in its own key:

```
tfstate container:
├── employee-app-dev.tfstate
├── employee-app-staging.tfstate
└── employee-app-prod.tfstate
```

### Network isolation

Each environment has its own **non-overlapping VNet CIDR**:

| Environment | VNet CIDR | App Subnet | PE Subnet |
|---|---|---|---|
| dev | `10.0.0.0/16` | `10.0.1.0/24` | `10.0.2.0/24` |
| staging | `10.1.0.0/16` | `10.1.1.0/24` | `10.1.2.0/24` |
| prod | `10.2.0.0/16` | `10.2.1.0/24` | `10.2.2.0/24` |

### Resource naming convention

All resources follow: `{type}-{project}-{environment}[-{suffix}]`

Examples:
- `func-empapp-dev`
- `cosmos-empapp-prod-a1b2c3`
- `kv-empapp-staging-x9y8z7`
- `vnet-empapp-prod`

---

## 🔑 Secrets Management

### How secrets flow at runtime

```
1. Terraform deploys resources
2. Terraform writes Cosmos connection string → Key Vault secret
3. Function App App Setting:
     COSMOS_CONNECTION_STRING = @Microsoft.KeyVault(SecretUri=https://kv-xxx.vault.azure.net/secrets/cosmos-connection-string/)
4. At runtime, Azure resolves the KV reference using the Function App's
   System-Assigned Managed Identity
5. No credentials exist in code, config, or environment variables directly
```

### Key Vault RBAC assignments

| Principal | Role | Scope |
|---|---|---|
| Terraform deployer (SP) | Key Vault Administrator | Key Vault |
| Function App (Managed Identity) | Key Vault Secrets User | Key Vault |

### Rotating secrets

To rotate the Cosmos DB primary key:

```bash
# 1. Regenerate secondary key in Cosmos
az cosmosdb keys regenerate --name cosmos-empapp-prod-xxx \
  --resource-group rg-empapp-prod \
  --key-kind secondary

# 2. Update the KV secret with the new secondary key
az keyvault secret set \
  --vault-name kv-empapp-prod-xxx \
  --name cosmos-primary-key \
  --value "NEW_KEY_VALUE"

# 3. Function App picks it up within 24h (or restart to force)
az functionapp restart --name func-empapp-prod --resource-group rg-empapp-prod
```

---

## 🏥 High Availability & Zone Redundancy

### What's zone-redundant

| Resource | Zone Redundancy Mechanism |
|---|---|
| Cosmos DB | `zone_redundant = true` on geo_location — data replicated across AZs |
| Function App | `zone_balancing_enabled = true` on Premium plan — instances spread across AZs |
| Storage Account | `account_replication_type = ZRS` — data replicated across AZs synchronously |
| Key Vault | Inherently zone-redundant in Azure (service-managed) |
| Static Web App | Global CDN with Azure backbone (multi-region by default) |

### Zone failure behaviour

- **Cosmos DB**: Continues serving reads and writes with zero downtime if one AZ fails (quorum maintained across remaining AZs)
- **Function App**: Remaining instances in healthy AZs continue serving traffic; Azure Load Balancer routes around failed AZ
- **Storage**: ZRS maintains availability; no data loss on single AZ failure

### RPO / RTO estimates

| Scenario | RPO | RTO |
|---|---|---|
| Single AZ failure | 0 (no data loss) | <1 min (auto failover) |
| Region outage | Dependent on Cosmos backup (4h interval) | Manual — add geo-replication for prod |

> **Recommendation for Production**: Add a second Cosmos DB geo-location in `westus` or `northeurope` for cross-region HA.

---

## 📊 Monitoring & Logging

### What's monitored

| Resource | Diagnostic Destination | Retention |
|---|---|---|
| Function App | Log Analytics Workspace | 90 days |
| Cosmos DB | Log Analytics Workspace | 90 days |
| Key Vault | Log Analytics Workspace | 90 days |
| Application Insights | Log Analytics Workspace | 90 days |

### Key metrics to alert on

```
# Function App errors
requests/failed > 5 per minute

# Cosmos DB throttled requests
CosmosDBAzureDiagnostics | where Category == "DataPlaneRequests" and statusCode == 429

# Function App cold starts
customMetrics | where name == "functionColdStartCount"

# Key Vault access denials
AzureDiagnostics | where ResourceProvider == "MICROSOFT.KEYVAULT" and ResultType == "Unauthorized"
```

### Querying logs

```bash
# View recent Function App logs
az monitor log-analytics query \
  --workspace $(terraform -chdir=infra output -raw log_analytics_workspace_id) \
  --analytics-query "FunctionAppLogs | where TimeGenerated > ago(1h) | order by TimeGenerated desc | take 50" \
  --output table
```

---

## 🐙 GitHub Repository Setup

```bash
# 1. Create repo (requires GitHub CLI)
gh repo create YOUR_ORG/azure-employee-app --public --description "Azure Employee Directory"

# 2. Clone and link
git clone https://github.com/YOUR_ORG/azure-employee-app.git
cd azure-employee-app

# 3. Copy project files (if starting from scratch)
cp -r /path/to/downloaded/files/* .

# 4. Create branch structure
git checkout -b develop
git push -u origin develop

git checkout -b staging
git push -u origin staging

# main branch (default)
git checkout main
git push -u origin main

# 5. Set branch protection rules
gh api repos/YOUR_ORG/azure-employee-app/branches/main/protection \
  --method PUT \
  --field required_status_checks='{"strict":true,"contexts":["test","security-scan"]}' \
  --field enforce_admins=true \
  --field required_pull_request_reviews='{"required_approving_review_count":1}' \
  --field restrictions=null

# 6. Initial commit
git add .
git commit -m "feat: initial project scaffold"
git push origin develop
```

---

## 🔧 Troubleshooting

### Terraform: "Error acquiring the state lock"

```bash
az storage blob lease break \
  --blob-name employee-app-dev.tfstate \
  --container-name tfstate \
  --account-name <SA_NAME>
```

### Function App: "COSMOS_CONNECTION_STRING" not resolved

```bash
# Check if managed identity has Key Vault access
az role assignment list \
  --assignee $(az functionapp identity show \
    --name func-empapp-dev \
    --resource-group rg-empapp-dev \
    --query principalId -o tsv) \
  --output table

# Force restart to pick up new KV references
az functionapp restart --name func-empapp-dev --resource-group rg-empapp-dev
```

### Cosmos DB: "Request blocked by private endpoint"

```bash
# Verify private endpoint DNS resolution from inside VNet
az network private-endpoint dns-zone-group list \
  --endpoint-name pe-cosmos-empapp-dev \
  --resource-group rg-empapp-dev

# Check NSG rules aren't blocking traffic
az network nsg rule list \
  --nsg-name nsg-pe-empapp-dev \
  --resource-group rg-empapp-dev \
  --output table
```

### GitHub Actions: "OIDC: No credential found"

1. Verify the subject claim matches the branch/environment
2. Check federated credentials on the App Registration in Azure AD
3. Re-run `./scripts/setup-github-oidc.sh` if needed

### Local dev: Frontend shows "Network error"

```bash
# Ensure Function App is running
cd backend && func start

# Verify proxy config in vite.config.js
# /api → http://localhost:7071/api

# Check CORS in local.settings.json
# "CORS": "http://localhost:5173"
```

---

## 💰 Cost Estimates (East US)

| Resource | SKU | Est. Monthly (USD) |
|---|---|---|
| Function App (Premium EP1) | 1 instance always-on | ~$130 |
| Cosmos DB (Serverless) | 1M RU + 1 GB storage | ~$1–5 |
| Key Vault (Standard) | 10K operations | ~$0.30 |
| Storage Account (ZRS Standard) | 10 GB | ~$2 |
| Log Analytics | 5 GB/day | ~$15 |
| Static Web App (Standard) | — | ~$9 |
| Application Insights | 5 GB/day | ~$15 |
| **Total (Dev)** | | **~$175/month** |

> **Cost saving tip**: Use `az functionapp stop` on dev environments outside working hours to reduce Function App costs by ~70%.

---

## 📄 License

MIT — see [LICENSE](LICENSE) for details.

---

*Built with ❤️ by the DevOps team | Questions? Open a GitHub issue.*
