export function HeadCells({ columns }: { columns: readonly string[] }) {
  return columns.map((column) => (
    <th scope="col" key={column} className="eyebrow py-2 pr-3 text-xs">
      {column}
    </th>
  ));
}
