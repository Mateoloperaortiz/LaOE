export function HeaderCells({ columns }: { columns: readonly string[] }) {
  return columns.map((column) => (
    <th key={column} scope="col" className="eyebrow py-2 pr-4 text-xs">
      {column}
    </th>
  ));
}
