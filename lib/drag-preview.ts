/**
 * Client-only floating preview for pointer-based row dragging. Clones the
 * rendered row into a fixed, fully opaque element that follows the pointer, so
 * the drag reads as the row itself being carried over the page. Uses the DOM
 * directly; import only from client components.
 */

const PREVIEW_ATTRIBUTE = "data-drag-preview";

/** Marks the FLIP animations this feature owns so they can be replaced. */
export const REORDER_ANIMATION_ID = "drag-reorder";

/** Vertical slide duration; matches the People/Companies pill's 200 ms. */
export const REORDER_DURATION_MS = 200;

export interface DragPreview {
  /** Move the preview so the original grab point stays under the pointer. */
  move: (clientX: number, clientY: number) => void;
  remove: () => void;
}

/** A cloned subtree must not duplicate DOM ids used by aria references. */
function stripIds(element: Element): void {
  element.removeAttribute("id");
  for (const child of element.querySelectorAll("[id]")) {
    child.removeAttribute("id");
  }
}

/** The cell widths of the source row, in order. */
function cellWidths(row: Element): number[] {
  return Array.from(row.querySelectorAll(":scope > th, :scope > td")).map(
    (cell) => cell.getBoundingClientRect().width,
  );
}

/**
 * Builds the floating copy. `source` is the row element that was pressed
 * (a `<tr>` or a `<div>`); `clientX/clientY` are the pointerdown coordinates so
 * the copy keeps the exact grab offset.
 */
export function createDragPreview(
  source: HTMLElement,
  clientX: number,
  clientY: number,
): DragPreview {
  const rect = source.getBoundingClientRect();
  const offsetX = clientX - rect.left;
  const offsetY = clientY - rect.top;

  const wrapper = document.createElement("div");
  wrapper.setAttribute(PREVIEW_ATTRIBUTE, "");
  wrapper.style.cssText = [
    "position:fixed",
    "left:0",
    "top:0",
    "z-index:9999",
    "pointer-events:none",
    "background:#fff",
    "border-radius:6px",
    "box-shadow:0 12px 28px rgba(0,0,0,0.18), 0 2px 6px rgba(0,0,0,0.10)",
    "overflow:hidden",
    "will-change:transform",
    `transform:translate(${rect.left}px, ${rect.top}px)`,
  ].join(";");

  if (source.tagName === "TR") {
    const tableEl = source.closest("table");
    const tableWidth = tableEl?.getBoundingClientRect().width ?? rect.width;
    const widthByCell = cellWidths(source);

    const row = source.cloneNode(true) as HTMLTableRowElement;
    stripIds(row);
    const cloneCells = Array.from(
      row.querySelectorAll(":scope > th, :scope > td"),
    ) as HTMLElement[];
    cloneCells.forEach((cell, index) => {
      const width = widthByCell[index];
      if (width !== undefined) cell.style.width = `${width}px`;
    });

    const table = document.createElement("table");
    if (tableEl !== null) table.className = tableEl.className;
    table.style.width = `${tableWidth}px`;
    table.style.tableLayout = "fixed";
    table.style.borderCollapse = "separate";

    const body = document.createElement("tbody");
    body.appendChild(row);
    table.appendChild(body);

    wrapper.style.width = `${tableWidth}px`;
    wrapper.appendChild(table);
  } else {
    const clone = source.cloneNode(true) as HTMLElement;
    stripIds(clone);
    clone.style.width = "100%";
    wrapper.style.width = `${rect.width}px`;
    wrapper.appendChild(clone);
  }

  document.body.appendChild(wrapper);

  return {
    move(nextX, nextY) {
      wrapper.style.transform = `translate(${nextX - offsetX}px, ${nextY - offsetY}px)`;
    },
    remove() {
      wrapper.remove();
    },
  };
}
