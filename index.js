"use strict";

const { app } = require("@azure/functions");
const { getEmployeesContainer } = require("../cosmos-client");

// ─── Shared helpers ──────────────────────────────────────────────────────────

function corsHeaders(req) {
  const allowedOrigin = process.env.ALLOWED_ORIGIN || "*";
  return {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  };
}

function jsonResponse(status, body, req) {
  return {
    status,
    headers: corsHeaders(req),
    body: JSON.stringify(body),
  };
}

function errorResponse(status, message, req, details = null) {
  return jsonResponse(status, { error: message, ...(details && { details }) }, req);
}

// ─── GET /api/employees ──────────────────────────────────────────────────────
app.http("listEmployees", {
  methods: ["GET", "OPTIONS"],
  authLevel: "function",
  route: "employees",
  handler: async (req, context) => {
    context.log("listEmployees invoked");

    // Handle pre-flight CORS
    if (req.method === "OPTIONS") {
      return { status: 204, headers: corsHeaders(req), body: "" };
    }

    try {
      const container = await getEmployeesContainer();

      // Support optional department filter: ?department=Engineering
      const department = req.query.get("department");
      const searchTerm = req.query.get("search");
      const pageSize = Math.min(parseInt(req.query.get("pageSize") || "50"), 200);
      const continuationToken = req.query.get("continuationToken") || undefined;

      let query = "SELECT c.id, c.employeeId, c.firstName, c.lastName, c.email, c.department, c.jobTitle, c.location, c.startDate FROM c";
      const parameters = [];

      const conditions = [];
      if (department) {
        conditions.push("c.department = @department");
        parameters.push({ name: "@department", value: department });
      }
      if (searchTerm) {
        conditions.push("(CONTAINS(LOWER(c.firstName), LOWER(@search)) OR CONTAINS(LOWER(c.lastName), LOWER(@search)) OR CONTAINS(LOWER(c.email), LOWER(@search)))");
        parameters.push({ name: "@search", value: searchTerm });
      }

      if (conditions.length > 0) {
        query += ` WHERE ${conditions.join(" AND ")}`;
      }

      query += " ORDER BY c.lastName ASC";

      const { resources: employees, continuationToken: nextToken } =
        await container.items
          .query(
            { query, parameters },
            {
              maxItemCount: pageSize,
              continuationToken,
            }
          )
          .fetchNext();

      return jsonResponse(200, {
        data: employees,
        count: employees.length,
        continuationToken: nextToken || null,
      }, req);

    } catch (err) {
      context.log.error("listEmployees error:", err.message);
      return errorResponse(500, "Failed to retrieve employees", req);
    }
  },
});

// ─── GET /api/employees/{id} ─────────────────────────────────────────────────
app.http("getEmployee", {
  methods: ["GET", "OPTIONS"],
  authLevel: "function",
  route: "employees/{id}",
  handler: async (req, context) => {
    context.log("getEmployee invoked:", req.params.id);

    if (req.method === "OPTIONS") {
      return { status: 204, headers: corsHeaders(req), body: "" };
    }

    const { id } = req.params;
    if (!id || typeof id !== "string" || id.length > 100) {
      return errorResponse(400, "Invalid employee ID", req);
    }

    try {
      const container = await getEmployeesContainer();

      // Query by employeeId field (across all partitions)
      const { resources } = await container.items
        .query({
          query: "SELECT * FROM c WHERE c.employeeId = @id",
          parameters: [{ name: "@id", value: id }],
        })
        .fetchAll();

      if (!resources || resources.length === 0) {
        return errorResponse(404, `Employee with ID '${id}' not found`, req);
      }

      return jsonResponse(200, { data: resources[0] }, req);

    } catch (err) {
      context.log.error("getEmployee error:", err.message);
      return errorResponse(500, "Failed to retrieve employee", req);
    }
  },
});

// ─── GET /api/departments ────────────────────────────────────────────────────
app.http("listDepartments", {
  methods: ["GET", "OPTIONS"],
  authLevel: "function",
  route: "departments",
  handler: async (req, context) => {
    context.log("listDepartments invoked");

    if (req.method === "OPTIONS") {
      return { status: 204, headers: corsHeaders(req), body: "" };
    }

    try {
      const container = await getEmployeesContainer();

      const { resources } = await container.items
        .query("SELECT DISTINCT VALUE c.department FROM c ORDER BY c.department ASC")
        .fetchAll();

      return jsonResponse(200, { data: resources }, req);

    } catch (err) {
      context.log.error("listDepartments error:", err.message);
      return errorResponse(500, "Failed to retrieve departments", req);
    }
  },
});
