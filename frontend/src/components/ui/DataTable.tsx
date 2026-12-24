import type { ReactNode } from "react";

export interface Column<T> {
  header: string;
  cell: (row: T) => ReactNode;
  className?: string;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  rowLabel?: (row: T) => string;
  empty?: ReactNode;
}

export function DataTable<T>({ columns, rows, rowKey, onRowClick, rowLabel, empty = "No records yet." }: DataTableProps<T>) {
  return (
    <div className="min-w-0 max-w-full overflow-x-auto">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-outline text-on-surface-variant">
            {columns.map((column, index) => (
              <th key={column.header} scope="col" className={`py-gutter-sm font-label text-label-sm ${index < columns.length - 1 ? "pr-gutter-md" : ""}`}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-outline-variant">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="py-gutter-lg font-body text-body-sm text-on-surface-variant text-center">
                {empty}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                onKeyDown={onRowClick ? (event) => (event.key === "Enter" || event.key === " ") && (event.preventDefault(), onRowClick(row)) : undefined}
                tabIndex={onRowClick ? 0 : undefined}
                aria-label={onRowClick && rowLabel ? rowLabel(row) : undefined}
                className={onRowClick ? "cursor-pointer hover:bg-surface-container-high focus-visible:bg-surface-container-high outline-none transition-colors duration-state-change" : undefined}
              >
                {columns.map((column, index) => (
                  <td key={column.header} className={`py-gutter-md ${index < columns.length - 1 ? "pr-gutter-md" : ""} ${column.className ?? ""}`}>
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
