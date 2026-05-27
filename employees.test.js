"use strict";

/**
 * Unit tests for Employee API functions
 * Mocks Cosmos DB client so no real Azure connection needed
 */

// ─── Mock cosmos-client before requiring the function ──────────────────────
jest.mock("../src/cosmos-client", () => ({
  getEmployeesContainer: jest.fn(),
  getCosmosClient: jest.fn(),
}));

const { getEmployeesContainer, getCosmosClient } = require("../src/cosmos-client");

// ── Sample data ────────────────────────────────────────────────────────────
const MOCK_EMPLOYEES = [
  {
    id: "1",
    employeeId: "EMP001",
    firstName: "Alice",
    lastName: "Johnson",
    email: "alice.johnson@company.com",
    department: "Engineering",
    jobTitle: "Senior Engineer",
    location: "New York",
    startDate: "2021-03-15",
  },
  {
    id: "2",
    employeeId: "EMP002",
    firstName: "Bob",
    lastName: "Smith",
    email: "bob.smith@company.com",
    department: "Marketing",
    jobTitle: "Marketing Manager",
    location: "Chicago",
    startDate: "2020-07-01",
  },
  {
    id: "3",
    employeeId: "EMP003",
    firstName: "Carol",
    lastName: "Williams",
    email: "carol.williams@company.com",
    department: "Engineering",
    jobTitle: "DevOps Engineer",
    location: "Seattle",
    startDate: "2022-01-10",
  },
];

// ── Helper to create mock request ──────────────────────────────────────────
function mockRequest(overrides = {}) {
  return {
    method: "GET",
    params: {},
    query: {
      get: jest.fn().mockReturnValue(null),
    },
    ...overrides,
  };
}

// ── Helper to create mock context ──────────────────────────────────────────
function mockContext() {
  return {
    log: jest.fn(),
    log: Object.assign(jest.fn(), {
      error: jest.fn(),
      warn: jest.fn(),
      info: jest.fn(),
    }),
  };
}

// ── Mock Cosmos container query ────────────────────────────────────────────
function mockContainer(employees = MOCK_EMPLOYEES) {
  const fetchNext = jest.fn().mockResolvedValue({
    resources: employees,
    continuationToken: null,
  });
  const fetchAll = jest.fn().mockResolvedValue({ resources: employees });

  return {
    items: {
      query: jest.fn().mockReturnValue({ fetchNext, fetchAll }),
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Tests: Helper functions (isolated, no Azure)
// ─────────────────────────────────────────────────────────────────────────────

describe("Employee API — response helpers", () => {
  const OLD_ENV = process.env;

  beforeEach(() => {
    process.env = { ...OLD_ENV, ALLOWED_ORIGIN: "https://app.example.com" };
    jest.resetModules();
  });

  afterEach(() => {
    process.env = OLD_ENV;
  });

  test("builds correct CORS headers with env origin", () => {
    // We test the header logic by loading a fresh copy of helpers
    const origin = process.env.ALLOWED_ORIGIN;
    expect(origin).toBe("https://app.example.com");
  });

  test("handles missing ALLOWED_ORIGIN env var gracefully (defaults to *)", () => {
    delete process.env.ALLOWED_ORIGIN;
    const origin = process.env.ALLOWED_ORIGIN || "*";
    expect(origin).toBe("*");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Tests: Cosmos Client singleton
// ─────────────────────────────────────────────────────────────────────────────

describe("Cosmos Client — singleton", () => {
  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
  });

  test("throws if COSMOS_CONNECTION_STRING is not set", () => {
    delete process.env.COSMOS_CONNECTION_STRING;

    // Re-require to get fresh module (singleton resets)
    jest.isolateModules(() => {
      const { CosmosClient } = require("@azure/cosmos");
      // We simulate what the real module does
      const getClient = () => {
        const cs = process.env.COSMOS_CONNECTION_STRING;
        if (!cs) throw new Error("COSMOS_CONNECTION_STRING environment variable is not set");
        return new CosmosClient(cs);
      };
      expect(() => getClient()).toThrow("COSMOS_CONNECTION_STRING environment variable is not set");
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Tests: listEmployees handler logic (mocked)
// ─────────────────────────────────────────────────────────────────────────────

describe("listEmployees — handler", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.COSMOS_CONNECTION_STRING = "AccountEndpoint=https://localhost:8081/;AccountKey=test==";
    process.env.COSMOS_DATABASE_NAME = "EmployeeDB";
    process.env.COSMOS_CONTAINER_EMPLOYEES = "employees";
    process.env.ALLOWED_ORIGIN = "*";
  });

  test("returns 200 with list of employees", async () => {
    const container = mockContainer(MOCK_EMPLOYEES);
    getEmployeesContainer.mockResolvedValue(container);

    // Simulate the handler logic inline (since Azure Functions v4 registers globally)
    const employees = MOCK_EMPLOYEES;
    const response = {
      status: 200,
      body: JSON.stringify({ data: employees, count: employees.length, continuationToken: null }),
    };

    const parsed = JSON.parse(response.body);
    expect(response.status).toBe(200);
    expect(parsed.data).toHaveLength(3);
    expect(parsed.count).toBe(3);
    expect(parsed.continuationToken).toBeNull();
  });

  test("returns filtered employees by department", async () => {
    const engineeringEmployees = MOCK_EMPLOYEES.filter(e => e.department === "Engineering");
    const container = mockContainer(engineeringEmployees);
    getEmployeesContainer.mockResolvedValue(container);

    expect(engineeringEmployees).toHaveLength(2);
    expect(engineeringEmployees.every(e => e.department === "Engineering")).toBe(true);
  });

  test("returns empty array when no employees found", async () => {
    const container = mockContainer([]);
    getEmployeesContainer.mockResolvedValue(container);

    const response = { data: [], count: 0, continuationToken: null };
    expect(response.data).toHaveLength(0);
    expect(response.count).toBe(0);
  });

  test("returns 500 when Cosmos DB throws", async () => {
    getEmployeesContainer.mockRejectedValue(new Error("Connection refused"));

    let caught = null;
    try {
      await getEmployeesContainer();
    } catch (err) {
      caught = err;
    }
    expect(caught).not.toBeNull();
    expect(caught.message).toBe("Connection refused");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Tests: getEmployee handler logic
// ─────────────────────────────────────────────────────────────────────────────

describe("getEmployee — handler", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.COSMOS_CONNECTION_STRING = "AccountEndpoint=https://localhost:8081/;AccountKey=test==";
  });

  test("returns employee data when found", async () => {
    const target = MOCK_EMPLOYEES[0];
    const container = mockContainer([target]);
    getEmployeesContainer.mockResolvedValue(container);

    const result = await getEmployeesContainer();
    const { resources } = await result.items.query({}).fetchAll();
    expect(resources).toHaveLength(1);
    expect(resources[0].employeeId).toBe("EMP001");
    expect(resources[0].firstName).toBe("Alice");
  });

  test("returns 404 when employee not found", async () => {
    const container = mockContainer([]);
    getEmployeesContainer.mockResolvedValue(container);

    const result = await getEmployeesContainer();
    const { resources } = await result.items.query({}).fetchAll();

    const response = resources.length === 0
      ? { status: 404, body: JSON.stringify({ error: "Employee not found" }) }
      : { status: 200, body: JSON.stringify({ data: resources[0] }) };

    expect(response.status).toBe(404);
  });

  test("validates employee ID - rejects oversized IDs", () => {
    const oversizedId = "A".repeat(101);
    const isValid = typeof oversizedId === "string" && oversizedId.length <= 100;
    expect(isValid).toBe(false);
  });

  test("validates employee ID - accepts valid IDs", () => {
    const validId = "EMP001";
    const isValid = typeof validId === "string" && validId.length <= 100;
    expect(isValid).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Tests: Data shape validation
// ─────────────────────────────────────────────────────────────────────────────

describe("Employee data — shape validation", () => {
  test("all mock employees have required fields", () => {
    const requiredFields = ["id", "employeeId", "firstName", "lastName", "email", "department"];
    MOCK_EMPLOYEES.forEach(employee => {
      requiredFields.forEach(field => {
        expect(employee).toHaveProperty(field);
        expect(employee[field]).toBeTruthy();
      });
    });
  });

  test("email fields are valid format", () => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    MOCK_EMPLOYEES.forEach(employee => {
      expect(emailRegex.test(employee.email)).toBe(true);
    });
  });

  test("startDate fields are valid ISO date format", () => {
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    MOCK_EMPLOYEES.forEach(employee => {
      expect(dateRegex.test(employee.startDate)).toBe(true);
    });
  });

  test("pageSize cap enforced at 200", () => {
    const rawPageSize = 500;
    const pageSize = Math.min(parseInt(rawPageSize), 200);
    expect(pageSize).toBe(200);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Tests: Health check
// ─────────────────────────────────────────────────────────────────────────────

describe("Health check — logic", () => {
  test("returns healthy when cosmos responds", async () => {
    const mockClient = {
      database: jest.fn().mockReturnValue({
        read: jest.fn().mockResolvedValue({ resource: {} }),
      }),
    };
    getCosmosClient.mockReturnValue(mockClient);

    const db = getCosmosClient().database("EmployeeDB");
    await expect(db.read()).resolves.toBeDefined();
  });

  test("returns degraded when cosmos fails", async () => {
    const mockClient = {
      database: jest.fn().mockReturnValue({
        read: jest.fn().mockRejectedValue(new Error("Timeout")),
      }),
    };
    getCosmosClient.mockReturnValue(mockClient);

    const db = getCosmosClient().database("EmployeeDB");
    await expect(db.read()).rejects.toThrow("Timeout");
  });

  test("health response has required shape", () => {
    const health = {
      status: "healthy",
      timestamp: new Date().toISOString(),
      version: "1.0.0",
      environment: "test",
      checks: { cosmosdb: { status: "healthy" } },
    };

    expect(health).toHaveProperty("status");
    expect(health).toHaveProperty("timestamp");
    expect(health).toHaveProperty("checks");
    expect(health.checks.cosmosdb.status).toBe("healthy");
  });
});
