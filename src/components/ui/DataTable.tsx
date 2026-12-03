import React from 'react';

export interface TableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  render: (row: T) => React.ReactNode;
}

interface DataTableProps<T> {
  columns: TableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  emptyText?: string;
  onRowClick?: (row: T) => void;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  emptyText = 'No matching records.',
  onRowClick,
}: DataTableProps<T>) {
  if (rows.length === 0) {
    return (
      <div className="py-8 text-center text-sm text-[#64748B] border border-[#E2DFD7] rounded-lg bg-white">
        {emptyText}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto border border-[#E2DFD7] rounded-lg bg-white">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-[#E2DFD7] bg-[#F9F8F5] text-xs font-semibold text-[#42546B]">
            {columns.map((col) => (
              <th
                key={col.key}
                className={`py-2.5 px-3.5 whitespace-nowrap ${
                  col.align === 'right' ? 'text-right' : 'text-left'
                }`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#E2DFD7] text-sm text-[#0F2137]">
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={
                onRowClick
                  ? 'hover:bg-[#F9F8F5] cursor-pointer transition-colors'
                  : 'hover:bg-[#F9F8F5]/60'
              }
            >
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={`py-2.5 px-3.5 align-middle ${
                    col.align === 'right' ? 'text-right tabular-nums' : 'text-left'
                  }`}
                >
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
