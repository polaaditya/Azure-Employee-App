import React, { memo } from "react";

// ─── Sub-components ───────────────────────────────────────────────────────────

const LoadingSpinner = () => (
  <div className="loading-container" role="status" aria-label="Loading employees">
    <div className="spinner" />
    <p>Loading employees...</p>
  </div>
);

const ErrorBanner = ({ message, onRetry }) => (
  <div className="error-banner" role="alert">
    <span className="error-icon">⚠️</span>
    <span>{message}</span>
    {onRetry && (
      <button onClick={onRetry} className="btn btn-secondary" aria-label="Retry loading">
        Retry
      </button>
    )}
  </div>
);

const EmptyState = ({ search, department }) => (
  <div className="empty-state" data-testid="empty-state">
    <span className="empty-icon">👥</span>
    <h3>No employees found</h3>
    <p>
      {search || department
        ? "Try adjusting your search or filter."
        : "No employee records exist yet."}
    </p>
  </div>
);

const DepartmentBadge = memo(({ department }) => {
  const colorMap = {
    Engineering:  "#dbeafe",
    Marketing:    "#fce7f3",
    HR:           "#dcfce7",
    Sales:        "#fef3c7",
    Finance:      "#ede9fe",
    Operations:   "#ffedd5",
    Legal:        "#fee2e2",
    Design:       "#ecfdf5",
  };
  const bg = colorMap[department] || "#f3f4f6";
  return (
    <span className="dept-badge" style={{ backgroundColor: bg }} aria-label={`Department: ${department}`}>
      {department}
    </span>
  );
});
DepartmentBadge.displayName = "DepartmentBadge";

const EmployeeRow = memo(({ employee }) => (
  <tr data-testid="employee-row">
    <td data-testid="employee-id">{employee.employeeId}</td>
    <td data-testid="employee-name">
      {employee.firstName} {employee.lastName}
    </td>
    <td data-testid="employee-email">
      <a href={`mailto:${employee.email}`}>{employee.email}</a>
    </td>
    <td data-testid="employee-department">
      <DepartmentBadge department={employee.department} />
    </td>
    <td>{employee.jobTitle}</td>
    <td>{employee.location}</td>
    <td>{employee.startDate}</td>
  </tr>
));
EmployeeRow.displayName = "EmployeeRow";

// ─── Main Component ───────────────────────────────────────────────────────────

const EmployeeTable = ({
  employees,
  departments,
  loading,
  error,
  search,
  selectedDept,
  hasMore,
  onSearchChange,
  onDeptChange,
  onLoadMore,
  onRefresh,
}) => {
  return (
    <div className="employee-table-wrapper">
      {/* Toolbar */}
      <div className="toolbar" role="toolbar" aria-label="Employee filters">
        <div className="search-wrapper">
          <span className="search-icon" aria-hidden="true">🔍</span>
          <input
            type="search"
            className="search-input"
            placeholder="Search by name or email…"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            aria-label="Search employees"
            data-testid="search-input"
          />
        </div>

        <select
          className="dept-select"
          value={selectedDept}
          onChange={(e) => onDeptChange(e.target.value)}
          aria-label="Filter by department"
          data-testid="dept-filter"
        >
          <option value="">All Departments</option>
          {departments.map((dept) => (
            <option key={dept} value={dept}>
              {dept}
            </option>
          ))}
        </select>

        <button
          className="btn btn-ghost"
          onClick={onRefresh}
          disabled={loading}
          aria-label="Refresh employee list"
          data-testid="refresh-btn"
        >
          ↻ Refresh
        </button>
      </div>

      {/* Status */}
      {error && <ErrorBanner message={error} onRetry={onRefresh} />}
      {loading && employees.length === 0 && <LoadingSpinner />}

      {/* Table */}
      {!loading && !error && employees.length === 0 ? (
        <EmptyState search={search} department={selectedDept} />
      ) : (
        <div className="table-container">
          <table className="employee-table" aria-label="Employee directory" data-testid="employee-table">
            <caption className="sr-only">
              Employee directory — {employees.length} records shown
            </caption>
            <thead>
              <tr>
                <th scope="col">ID</th>
                <th scope="col">Name</th>
                <th scope="col">Email</th>
                <th scope="col">Department</th>
                <th scope="col">Job Title</th>
                <th scope="col">Location</th>
                <th scope="col">Start Date</th>
              </tr>
            </thead>
            <tbody>
              {employees.map((emp) => (
                <EmployeeRow key={emp.id} employee={emp} />
              ))}
            </tbody>
          </table>

          {hasMore && (
            <div className="load-more">
              <button
                className="btn btn-primary"
                onClick={onLoadMore}
                disabled={loading}
                data-testid="load-more-btn"
              >
                {loading ? "Loading…" : "Load More"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export { ErrorBanner, LoadingSpinner, EmptyState, DepartmentBadge };
export default EmployeeTable;
